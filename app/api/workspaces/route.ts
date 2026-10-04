import { desc, eq, sql } from "drizzle-orm";
import { organizationMembers, organizations } from "@/db/schema";
import { apiError, requireApiUser } from "@/app/lib/api";

export async function GET() {
  try {
    const auth = await requireApiUser();
    if (!auth) return Response.json({ error: "Sign in is required." }, { status: 401 });
    const rows = await auth.db.select({
      id: organizations.id, name: organizations.name, slug: organizations.slug, role: organizationMembers.role, updatedAt: organizations.updatedAt,
      logoStorageKey: organizations.logoStorageKey,
      memberCount: sql<number>`(select count(*) from organization_members om where om.organization_id = ${organizations.id})`,
      projectCount: sql<number>`(select count(*) from projects p where p.organization_id = ${organizations.id})`,
    }).from(organizationMembers).innerJoin(organizations, eq(organizationMembers.organizationId, organizations.id)).where(eq(organizationMembers.userEmail, auth.user.email)).orderBy(desc(organizations.updatedAt));
    return Response.json({ workspaces: rows.map(({ logoStorageKey, ...row }) => ({ ...row, logoUrl: logoStorageKey ? workspaceLogoUrl(row.id, row.updatedAt) : null, memberCount: Number(row.memberCount), projectCount: Number(row.projectCount) })) });
  } catch (error) { return apiError(error); }
}

export async function POST(request: Request) {
  try {
    const auth = await requireApiUser();
    if (!auth) return Response.json({ error: "Sign in is required." }, { status: 401 });
    const payload = await request.json() as { name?: unknown };
    const name = cleanText(payload.name, 90);
    if (!name) return Response.json({ error: "Company or workspace name is required." }, { status: 400 });
    const id = crypto.randomUUID(), now = Date.now();
    const workspace = { id, name, slug: `${slugify(name)}-${id.slice(0, 8)}`, createdBy: auth.user.email, createdAt: now, updatedAt: now };
    await auth.db.batch([
      auth.db.insert(organizations).values(workspace),
      auth.db.insert(organizationMembers).values({ organizationId: id, userEmail: auth.user.email, role: "OWNER", addedAt: now }),
    ]);
    return Response.json({ workspace: { ...workspace, role: "OWNER", logoUrl: null, memberCount: 1, projectCount: 0 } }, { status: 201 });
  } catch (error) { return apiError(error); }
}

function cleanText(value: unknown, max: number) { return typeof value === "string" ? value.trim().slice(0, max) : ""; }
function slugify(value: string) { return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48) || "workspace"; }
function workspaceLogoUrl(workspaceId: string, updatedAt: number) { return `/api/workspaces/${workspaceId}/logo?v=${updatedAt}`; }
