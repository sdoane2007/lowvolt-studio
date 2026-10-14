import { and, eq } from "drizzle-orm";
import { customerSites, organizationMembers, organizations, prints, projectMembers, projects, users } from "@/db/schema";
import { apiError, getProjectRole, requireApiUser } from "@/app/lib/api";
import { canEdit, canEditSystemInfo, canViewPricing } from "@/app/lib/access";
import { proposalSummaries } from "@/app/lib/proposal-server";
import { findInstallJob } from "@/app/lib/install-server";
import { findCustomerSite, findWorkspaceCustomer, projectCustomer, resolveJobSite } from "@/app/lib/customers-server";

type RouteContext = { params: Promise<{ projectId: string }> };
type Bucket = Awaited<ReturnType<typeof requireApiUser>> extends infer A ? A extends { bindings: { BUCKET: infer B } } ? B : never : never;

export async function GET(request: Request, context: RouteContext) {
  try {
    const auth = await requireApiUser();
    if (!auth) return Response.json({ error: "Sign in is required." }, { status: 401 });
    const { projectId } = await context.params;
    const role = await getProjectRole(auth.db, projectId, auth.user.email);
    if (!role) return Response.json({ error: "Project not found or not shared with you." }, { status: 404 });

    const [project] = await auth.db.select().from(projects).where(eq(projects.id, projectId)).limit(1);
    if (!project) return Response.json({ error: "Project not found." }, { status: 404 });
    const [organization] = project.organizationId
      ? await auth.db.select({ id: organizations.id, logoStorageKey: organizations.logoStorageKey, updatedAt: organizations.updatedAt }).from(organizations).where(eq(organizations.id, project.organizationId)).limit(1)
      : [];
    const requestedPrintId = new URL(request.url).searchParams.get("printId");
    const members = requestedPrintId ? [] : project.organizationId
      ? await auth.db.select({ email: users.email, displayName: users.displayName, role: organizationMembers.role, addedAt: organizationMembers.addedAt }).from(organizationMembers).innerJoin(users, eq(organizationMembers.userEmail, users.email)).where(eq(organizationMembers.organizationId, project.organizationId))
      : await auth.db.select({ email: users.email, displayName: users.displayName, role: projectMembers.role, addedAt: projectMembers.addedAt }).from(projectMembers).innerJoin(users, eq(projectMembers.userEmail, users.email)).where(eq(projectMembers.projectId, projectId));
    const storedPrints = await auth.db.select().from(prints).where(requestedPrintId ? and(eq(prints.projectId, projectId), eq(prints.id, requestedPrintId)) : eq(prints.projectId, projectId));
    // The customer this job is filed under; the proposal fills its client block from it.
    const customer = requestedPrintId ? null : await projectCustomer(auth.db, project.customerId);
    const { scopeOfWorkJson, systemInfoJson, ...projectDetails } = project;
    const legacyScopeOfWork = parseProjectDocument(scopeOfWorkJson);
    const legacySystemInfo = parseProjectDocument(systemInfoJson);
    const projectPrints = storedPrints.map(({ scopeOfWorkJson: printScopeJson, systemInfoJson: printSystemJson, ...printDetails }) => ({
      ...printDetails,
      scopeOfWork: parseProjectDocument(printScopeJson) || legacyScopeOfWork,
      systemInfo: parseProjectDocument(printSystemJson) || legacySystemInfo,
    }));
    // The job page shows the proposal's number and status; only roles that can see pricing get it.
    const proposal = !requestedPrintId && project.organizationId && canViewPricing(role) ? (await proposalSummaries(auth.db, [projectId])).get(projectId) ?? null : null;
    const installJob = requestedPrintId ? null : await findInstallJob(auth.db, projectId);
    return Response.json({ proposal, installJob, project: { ...projectDetails, customer, companyLogoUrl: organization?.logoStorageKey ? `/api/workspaces/${organization.id}/logo?v=${organization.updatedAt}` : null }, role, currentUserEmail: auth.user.email, members, prints: projectPrints });
  } catch (error) { return apiError(error); }
}

export async function DELETE(_request: Request, context: RouteContext) {
  try {
    const auth = await requireApiUser();
    if (!auth) return Response.json({ error: "Sign in is required." }, { status: 401 });
    const { projectId } = await context.params;
    const role = await getProjectRole(auth.db, projectId, auth.user.email);
    if (role !== "OWNER") return Response.json({ error: "Only the workspace owner can delete this project." }, { status: 403 });
    await auth.db.delete(projects).where(eq(projects.id, projectId));
    // Database rows cascade, but stored files do not. Remove them so they don't pile up in storage.
    try { await deleteProjectFiles(auth.bindings.BUCKET, projectId); }
    catch (error) { console.error("Project deleted but some stored files could not be removed.", { projectId, error }); }
    return Response.json({ ok: true });
  } catch (error) { return apiError(error); }
}

async function deleteProjectFiles(bucket: Bucket, projectId: string) {
  const prefix = `projects/${projectId}/`;
  let cursor: string | undefined;
  do {
    const listed = await bucket.list({ prefix, cursor, limit: 1000 });
    const keys = listed.objects.map((object: { key: string }) => object.key);
    if (keys.length) await bucket.delete(keys);
    cursor = listed.truncated ? listed.cursor : undefined;
  } while (cursor);
}

export async function PATCH(request: Request, context: RouteContext) {
  try {
    const auth = await requireApiUser();
    if (!auth) return Response.json({ error: "Sign in is required." }, { status: 401 });
    const { projectId } = await context.params;
    const role = await getProjectRole(auth.db, projectId, auth.user.email);
    if (!role) return Response.json({ error: "Project access is required." }, { status: 403 });
    const payload = await request.json() as { status?: unknown; document?: unknown; details?: unknown; customerId?: unknown; siteId?: unknown };
    if (payload.siteId !== undefined && payload.customerId === undefined) {
      // Moves the job to another of its customer's sites (or none). The site's name and address are copied to the job.
      if (!canEdit(role)) return Response.json({ error: "Owner, Admin, or Designer access is required to change a project's site." }, { status: 403 });
      const [project] = await auth.db.select({ organizationId: projects.organizationId, customerId: projects.customerId }).from(projects).where(eq(projects.id, projectId)).limit(1);
      if (!project?.organizationId || !project.customerId) return Response.json({ error: "File this project under a customer before choosing a site." }, { status: 400 });
      const updatedAt = Date.now();
      if (payload.siteId === null) {
        await auth.db.update(projects).set({ siteId: null, updatedAt }).where(eq(projects.id, projectId));
        return Response.json({ project: { id: projectId, siteId: null, updatedAt } });
      }
      if (typeof payload.siteId !== "string") return Response.json({ error: "Choose a site." }, { status: 400 });
      const site = await findCustomerSite(auth.db, project.organizationId, project.customerId, payload.siteId);
      if (!site || site.archived) return Response.json({ error: "That site was not found or has been archived." }, { status: 400 });
      await auth.db.update(projects).set({ siteId: site.id, siteName: site.name, address: site.address, updatedAt }).where(eq(projects.id, projectId));
      return Response.json({ project: { id: projectId, siteId: site.id, siteName: site.name, address: site.address, updatedAt } });
    }
    if (payload.customerId !== undefined) {
      // Files the job under a customer in the same workspace, or removes it from its customer (null).
      if (!canEdit(role)) return Response.json({ error: "Owner, Admin, or Designer access is required to change a project's customer." }, { status: 403 });
      if (payload.status !== undefined || payload.document !== undefined || payload.details !== undefined) return Response.json({ error: "Save the customer separately." }, { status: 400 });
      const [project] = await auth.db.select({ organizationId: projects.organizationId, customerId: projects.customerId, siteId: projects.siteId, siteName: projects.siteName, address: projects.address }).from(projects).where(eq(projects.id, projectId)).limit(1);
      if (!project?.organizationId) return Response.json({ error: "Customers are available for projects in a company workspace." }, { status: 400 });
      let customerId: string | null = null;
      if (payload.customerId !== null) {
        if (typeof payload.customerId !== "string") return Response.json({ error: "Choose a customer." }, { status: 400 });
        const customer = await findWorkspaceCustomer(auth.db, project.organizationId, payload.customerId);
        if (!customer || customer.archived) return Response.json({ error: "That customer was not found or has been archived." }, { status: 400 });
        customerId = customer.id;
      }
      const updatedAt = Date.now();
      // A new customer means a new site: match or create one from the job's site name and address.
      let siteId = customerId === project.customerId ? project.siteId : null;
      const site = customerId && customerId !== project.customerId ? await resolveJobSite(auth.db, { workspaceId: project.organizationId, customerId, siteName: project.siteName, address: project.address, createdBy: auth.user.email, now: updatedAt }) : null;
      if (site) siteId = site.siteId;
      const update = auth.db.update(projects).set({ customerId, siteId, updatedAt }).where(eq(projects.id, projectId));
      if (site?.newSite) await auth.db.batch([auth.db.insert(customerSites).values(site.newSite), update]);
      else await update;
      return Response.json({ project: { id: projectId, customerId, siteId, customer: await projectCustomer(auth.db, customerId), updatedAt } });
    }
    if (payload.details !== undefined) {
      if (!canEdit(role)) return Response.json({ error: "Owner, Admin, or Designer access is required to edit project information." }, { status: 403 });
      if (payload.status !== undefined || payload.document !== undefined) return Response.json({ error: "Save project information separately." }, { status: 400 });
      if (!payload.details || typeof payload.details !== "object") return Response.json({ error: "Project information is invalid." }, { status: 400 });
      const details = payload.details as Record<string, unknown>;
      const limits = { name: 100, siteName: 120, address: 220, companyName: 120 } as const;
      for (const [field, max] of Object.entries(limits)) {
        if (typeof details[field] !== "string" || (details[field] as string).trim().length > max) return Response.json({ error: `Enter valid ${field === "name" ? "project name" : field === "siteName" ? "site name" : field === "companyName" ? "company name" : "address"} (${max} characters maximum).` }, { status: 400 });
      }
      const changes = { name: (details.name as string).trim(), siteName: (details.siteName as string).trim(), address: (details.address as string).trim(), companyName: (details.companyName as string).trim(), updatedAt: Date.now() };
      if (!changes.name) return Response.json({ error: "Project name is required." }, { status: 400 });
      const result = await auth.db.update(projects).set(changes).where(eq(projects.id, projectId)).returning({ id: projects.id });
      if (!result.length) return Response.json({ error: "Project not found." }, { status: 404 });
      return Response.json({ project: { id: projectId, ...changes } });
    }
    if (payload.document !== undefined) {
      if (payload.status !== undefined) return Response.json({ error: "Save project status and documents separately." }, { status: 400 });
      const document = validateProjectDocument(payload.document);
      if (!document) return Response.json({ error: "The project document is invalid." }, { status: 400 });
      const canEditDocument = document.kind === "systemInfo" ? canEditSystemInfo(role) : canEdit(role);
      if (!canEditDocument) return Response.json({ error: document.kind === "systemInfo" ? "Technician access is required to edit system information and notes." : "Owner, Admin, or Designer access is required to edit the scope of work." }, { status: 403 });
      const now = Date.now();
      const savedDocument = { title: document.title, content: document.content, updatedAt: now, updatedBy: auth.user.email };
      const changes = document.kind === "scopeOfWork"
        ? { scopeOfWorkJson: JSON.stringify(savedDocument), updatedAt: now }
        : { systemInfoJson: JSON.stringify(savedDocument), updatedAt: now };
      const result = await auth.db.update(projects).set(changes).where(eq(projects.id, projectId)).returning({ id: projects.id });
      if (!result.length) return Response.json({ error: "Project not found." }, { status: 404 });
      return Response.json({ project: { id: projectId, documentKind: document.kind, document: savedDocument, updatedAt: now } });
    }
    if (!canEdit(role)) return Response.json({ error: "Owner, Admin, or Designer access is required to move this project." }, { status: 403 });
    if (payload.status !== "ACTIVE" && payload.status !== "STORED") return Response.json({ error: "Choose Active or Stored project status." }, { status: 400 });
    const updatedAt = Date.now();
    await auth.db.update(projects).set({ status: payload.status, updatedAt }).where(eq(projects.id, projectId));
    return Response.json({ project: { id: projectId, status: payload.status, updatedAt } });
  } catch (error) { return apiError(error); }
}

function validateProjectDocument(value: unknown) {
  if (!value || typeof value !== "object") return null;
  const input = value as Record<string, unknown>;
  if (input.kind !== "scopeOfWork" && input.kind !== "systemInfo") return null;
  if (typeof input.title !== "string" || !input.title.trim() || input.title.trim().length > 120) return null;
  if (typeof input.content !== "string" || input.content.length > 100_000) return null;
  return { kind: input.kind, title: input.title.trim(), content: input.content };
}

function parseProjectDocument(value: string | null) {
  if (!value) return null;
  try {
    const parsed = JSON.parse(value) as Record<string, unknown>;
    if (typeof parsed.title !== "string" || typeof parsed.content !== "string") return null;
    return { title: parsed.title.slice(0, 120), content: parsed.content.slice(0, 100_000), updatedAt: typeof parsed.updatedAt === "number" ? parsed.updatedAt : 0, updatedBy: typeof parsed.updatedBy === "string" ? parsed.updatedBy : "" };
  } catch { return null; }
}
