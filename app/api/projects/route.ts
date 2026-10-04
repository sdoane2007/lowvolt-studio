import { desc, eq, sql } from "drizzle-orm";
import { organizationMembers, organizations, prints, projectMembers, projects } from "@/db/schema";
import { apiError, requireApiUser } from "@/app/lib/api";
import { canEdit, isProjectRole, type ProjectRole } from "@/app/lib/access";

export async function GET() {
  try {
    const context = await requireApiUser();
    if (!context) return Response.json({ error: "Sign in is required." }, { status: 401 });

    const directRows = await context.db
      .select({
        id: projects.id,
        organizationId: projects.organizationId,
        organizationName: organizations.name,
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
      .leftJoin(prints, eq(prints.projectId, projects.id))
      .where(eq(projectMembers.userEmail, context.user.email))
      .groupBy(projects.id, projectMembers.role, organizations.name)
      .orderBy(desc(projects.updatedAt));

    const organizationRows = await context.db.select({
      id: projects.id, organizationId: projects.organizationId, organizationName: organizations.name, name: projects.name, siteName: projects.siteName, address: projects.address, companyName: projects.companyName, status: projects.status,
      role: organizationMembers.role, updatedAt: projects.updatedAt, printCount: sql<number>`count(distinct ${prints.id})`,
      memberCount: sql<number>`(select count(*) from organization_members om where om.organization_id = ${projects.organizationId})`,
    }).from(organizationMembers).innerJoin(organizations, eq(organizationMembers.organizationId, organizations.id)).innerJoin(projects, eq(projects.organizationId, organizations.id)).leftJoin(prints, eq(prints.projectId, projects.id)).where(eq(organizationMembers.userEmail, context.user.email)).groupBy(projects.id, organizationMembers.role, organizations.name).orderBy(desc(projects.updatedAt));

    const byId = new Map<string, (typeof directRows)[number] | (typeof organizationRows)[number]>();
    for (const row of [...directRows, ...organizationRows]) {
      const current = byId.get(row.id);
      if (!current || roleRank(row.role) > roleRank(current.role)) byId.set(row.id, row);
    }
    const rows = [...byId.values()].sort((left, right) => right.updatedAt - left.updatedAt);
    return Response.json({ projects: rows.map((row) => ({ ...row, printCount: Number(row.printCount), memberCount: Number(row.memberCount) })) });
  } catch (error) { return apiError(error); }
}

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
    const project = {
      id: crypto.randomUUID(),
      organizationId: organization.id,
      name,
      siteName: text(payload.siteName, 120),
      address: text(payload.address, 220),
      companyName: text(payload.companyName, 120) || organization.name,
      status: "ACTIVE",
      ownerEmail: context.user.email,
      createdAt: now,
      updatedAt: now,
    };
    await context.db.batch([
      context.db.insert(projects).values(project),
      context.db.insert(projectMembers).values({ projectId: project.id, userEmail: context.user.email, role: organization.role, addedAt: now }),
    ]);

    return Response.json({ project: { ...project, organizationName: organization.name, role: organization.role, printCount: 0, memberCount: 1 } }, { status: 201 });
  } catch (error) { return apiError(error); }
}

function text(value: unknown, max: number) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function roleRank(value: unknown) { const role = isProjectRole(value) ? value : "VIEWER"; return ({ OWNER: 5, ADMIN: 4, DESIGNER: 3, TECHNICIAN: 2, VIEWER: 1 } satisfies Record<ProjectRole, number>)[role]; }
