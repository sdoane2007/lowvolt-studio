import { desc, eq, inArray, sql } from "drizzle-orm";
import { customers, organizationMembers, organizations, prints, projectMembers, projectProposals, projects } from "@/db/schema";
import { apiError, requireApiUser } from "@/app/lib/api";
import { canEdit, canViewPricing, isProjectRole, type ProjectRole } from "@/app/lib/access";
import { parseStoredJson } from "@/app/lib/proposal";
import { cleanPricingSnapshot, cleanStatus, displayNumber } from "@/app/lib/proposal-lifecycle";
import { cleanCustomer, customerProblem, findCustomerByName, type CustomerInput } from "@/app/lib/customers";
import { findWorkspaceCustomer, workspaceCustomerNames } from "@/app/lib/customers-server";

export async function GET() {
  try {
    const context = await requireApiUser();
    if (!context) return Response.json({ error: "Sign in is required." }, { status: 401 });

    const directRows = await context.db
      .select({
        id: projects.id,
        organizationId: projects.organizationId,
        organizationName: organizations.name,
        customerId: projects.customerId,
        customerName: customers.name,
        name: projects.name,
        siteName: projects.siteName,
        address: projects.address,
        companyName: projects.companyName,
        status: projects.status,
        role: projectMembers.role,
        updatedAt: projects.updatedAt,
        printCount: sql<number>`count(distinct ${prints.id})`,
        memberCount: sql<number>`(select count(*) from project_members pm where pm.project_id = ${projects.id})`,
      })
      .from(projectMembers)
      .innerJoin(projects, eq(projectMembers.projectId, projects.id))
      .leftJoin(organizations, eq(projects.organizationId, organizations.id))
      .leftJoin(customers, eq(projects.customerId, customers.id))
      .leftJoin(prints, eq(prints.projectId, projects.id))
      .where(eq(projectMembers.userEmail, context.user.email))
      .groupBy(projects.id, projectMembers.role, organizations.name, customers.name)
      .orderBy(desc(projects.updatedAt));

    const organizationRows = await context.db.select({
      id: projects.id, organizationId: projects.organizationId, organizationName: organizations.name, customerId: projects.customerId, customerName: customers.name, name: projects.name, siteName: projects.siteName, address: projects.address, companyName: projects.companyName, status: projects.status,
      role: organizationMembers.role, updatedAt: projects.updatedAt, printCount: sql<number>`count(distinct ${prints.id})`,
      memberCount: sql<number>`(select count(*) from organization_members om where om.organization_id = ${projects.organizationId})`,
    }).from(organizationMembers).innerJoin(organizations, eq(organizationMembers.organizationId, organizations.id)).innerJoin(projects, eq(projects.organizationId, organizations.id)).leftJoin(customers, eq(projects.customerId, customers.id)).leftJoin(prints, eq(prints.projectId, projects.id)).where(eq(organizationMembers.userEmail, context.user.email)).groupBy(projects.id, organizationMembers.role, organizations.name, customers.name).orderBy(desc(projects.updatedAt));

    const byId = new Map<string, (typeof directRows)[number] | (typeof organizationRows)[number]>();
    for (const row of [...directRows, ...organizationRows]) {
      const current = byId.get(row.id);
      if (!current || roleRank(row.role) > roleRank(current.role)) byId.set(row.id, row);
    }
    const rows = [...byId.values()].sort((left, right) => right.updatedAt - left.updatedAt);
    // Proposal status and frozen totals, only for roles that can see pricing.
    const pricedIds = rows.filter((row) => isProjectRole(row.role) && canViewPricing(row.role)).map((row) => row.id);
    const proposals = new Map<string, { number: string; status: ReturnType<typeof cleanStatus>; revision: number; total: number | null; sentAt: number | null; decidedAt: number | null }>();
    for (let start = 0; start < pricedIds.length; start += 90) {
      const chunk = pricedIds.slice(start, start + 90);
      const proposalRows = await context.db.select({ projectId: projectProposals.projectId, proposalJson: projectProposals.proposalJson, status: projectProposals.status, revision: projectProposals.revision, pricingJson: projectProposals.pricingJson, sentAt: projectProposals.sentAt, decidedAt: projectProposals.decidedAt })
        .from(projectProposals).where(inArray(projectProposals.projectId, chunk));
      for (const proposal of proposalRows) {
        const stored = parseStoredJson(proposal.proposalJson) as { number?: unknown } | null;
        const number = typeof stored?.number === "string" ? stored.number : "";
        proposals.set(proposal.projectId, { number: number ? displayNumber(number, proposal.revision) : "", status: cleanStatus(proposal.status), revision: proposal.revision, total: cleanPricingSnapshot(parseStoredJson(proposal.pricingJson))?.total ?? null, sentAt: proposal.sentAt, decidedAt: proposal.decidedAt });
      }
    }
    return Response.json({ projects: rows.map((row) => ({ ...row, customerName: row.customerName ?? "", printCount: Number(row.printCount), memberCount: Number(row.memberCount), proposal: proposals.get(row.id) ?? null })) });
  } catch (error) { return apiError(error); }
}

/** Creates a project, filed under an existing customer (`customerId`) or a new one (`newCustomer`). */
export async function POST(request: Request) {
  try {
    const context = await requireApiUser();
    if (!context) return Response.json({ error: "Sign in is required." }, { status: 401 });
    const payload = (await request.json()) as Record<string, unknown>;
    const name = text(payload.name, 100);
    if (!name) return Response.json({ error: "Project name is required." }, { status: 400 });
    const requestedOrganizationId = text(payload.organizationId, 36);
    const availableOrganizations = await context.db.select({ id: organizations.id, name: organizations.name, role: organizationMembers.role }).from(organizationMembers).innerJoin(organizations, eq(organizationMembers.organizationId, organizations.id)).where(eq(organizationMembers.userEmail, context.user.email));
    const organization = availableOrganizations.find((item) => item.id === requestedOrganizationId) || availableOrganizations.find((item) => isProjectRole(item.role) && canEdit(item.role));
    if (!organization || !isProjectRole(organization.role) || !canEdit(organization.role)) return Response.json({ error: "Owner, Admin, or Designer access is required to create a project in this workspace." }, { status: 403 });

    const now = Date.now();
    // Resolve the customer before writing anything, so a bad customer never leaves a half-created project.
    let customer: { id: string; name: string } | null = null;
    let newCustomerRow: (CustomerInput & { id: string; organizationId: string; archived: boolean; createdBy: string; createdAt: number; updatedAt: number }) | null = null;
    const requestedCustomerId = text(payload.customerId, 36);
    if (payload.newCustomer && typeof payload.newCustomer === "object") {
      const input = cleanCustomer(payload.newCustomer);
      if (!input) return Response.json({ error: "Enter the new customer's name." }, { status: 400 });
      const problem = customerProblem(input);
      if (problem) return Response.json({ error: problem }, { status: 400 });
      // Typing an existing customer's name files the job under that customer instead of creating a duplicate.
      const existing = findCustomerByName(await workspaceCustomerNames(context.db, organization.id), input.name);
      if (existing) customer = { id: existing.id, name: existing.name };
      else {
        newCustomerRow = { id: crypto.randomUUID(), organizationId: organization.id, ...input, archived: false, createdBy: context.user.email, createdAt: now, updatedAt: now };
        customer = { id: newCustomerRow.id, name: newCustomerRow.name };
      }
    } else if (requestedCustomerId) {
      const found = await findWorkspaceCustomer(context.db, organization.id, requestedCustomerId);
      if (!found || found.archived) return Response.json({ error: "That customer was not found or has been archived. Choose another customer." }, { status: 400 });
      customer = { id: found.id, name: found.name };
    }

    const project = {
      id: crypto.randomUUID(),
      organizationId: organization.id,
      customerId: customer?.id ?? null,
      name,
      siteName: text(payload.siteName, 120),
      address: text(payload.address, 220),
      companyName: text(payload.companyName, 120) || organization.name,
      status: "ACTIVE",
      ownerEmail: context.user.email,
      createdAt: now,
      updatedAt: now,
    };
    const statements = [
      ...(newCustomerRow ? [context.db.insert(customers).values(newCustomerRow)] : []),
      context.db.insert(projects).values(project),
      context.db.insert(projectMembers).values({ projectId: project.id, userEmail: context.user.email, role: organization.role, addedAt: now }),
    ];
    await context.db.batch(statements as [typeof statements[number], ...typeof statements]);

    return Response.json({ project: { ...project, customerName: customer?.name ?? "", organizationName: organization.name, role: organization.role, printCount: 0, memberCount: 1 } }, { status: 201 });
  } catch (error) { return apiError(error); }
}

function text(value: unknown, max: number) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function roleRank(value: unknown) { const role = isProjectRole(value) ? value : "VIEWER"; return ({ OWNER: 5, ADMIN: 4, DESIGNER: 3, TECHNICIAN: 2, VIEWER: 1 } satisfies Record<ProjectRole, number>)[role]; }
