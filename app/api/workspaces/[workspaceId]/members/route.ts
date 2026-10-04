import { and, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db";
import { organizationMembers, organizations, projectMembers, projects, users } from "@/db/schema";
import { apiError, requireApiUser } from "@/app/lib/api";
import { canManageMembers, isProjectRole, type ProjectRole } from "@/app/lib/access";

type RouteContext = { params: Promise<{ workspaceId: string }> };

export async function GET(_request: Request, context: RouteContext) {
  try {
    const auth = await requireApiUser();
    if (!auth) return Response.json({ error: "Sign in is required." }, { status: 401 });
    const { workspaceId } = await context.params;
    const role = await workspaceRole(auth.db, workspaceId, auth.user.email);
    if (!role) return Response.json({ error: "Workspace not found." }, { status: 404 });
    const [workspace] = await auth.db.select({ id: organizations.id, name: organizations.name, slug: organizations.slug }).from(organizations).where(eq(organizations.id, workspaceId)).limit(1);
    const members = await auth.db.select({ email: users.email, displayName: users.displayName, role: organizationMembers.role, addedAt: organizationMembers.addedAt }).from(organizationMembers).innerJoin(users, eq(organizationMembers.userEmail, users.email)).where(eq(organizationMembers.organizationId, workspaceId));
    return Response.json({ workspace, role, currentUserEmail: auth.user.email, members });
  } catch (error) { return apiError(error); }
}

export async function POST(request: Request, context: RouteContext) {
  try {
    const auth = await requireApiUser();
    if (!auth) return Response.json({ error: "Sign in is required." }, { status: 401 });
    const { workspaceId } = await context.params;
    const currentRole = await workspaceRole(auth.db, workspaceId, auth.user.email);
    if (!currentRole || !canManageMembers(currentRole)) return Response.json({ error: "You do not have permission to manage this workspace." }, { status: 403 });
    const payload = await request.json() as { email?: unknown; role?: unknown };
    const email = typeof payload.email === "string" ? payload.email.trim().toLowerCase().slice(0, 254) : "";
    const role = payload.role;
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return Response.json({ error: "Enter a valid user email." }, { status: 400 });
    if (!isProjectRole(role) || role === "OWNER") return Response.json({ error: "Select Admin, Designer, Technician, or Viewer access." }, { status: 400 });
    if (currentRole === "ADMIN" && role === "ADMIN") return Response.json({ error: "Only the workspace owner can add another admin." }, { status: 403 });
    const now = Date.now();
    await auth.db.insert(users).values({ email, displayName: email, createdAt: now, lastSeenAt: now }).onConflictDoNothing({ target: users.email });
    await auth.db.insert(organizationMembers).values({ organizationId: workspaceId, userEmail: email, role, addedAt: now }).onConflictDoUpdate({ target: [organizationMembers.organizationId, organizationMembers.userEmail], set: { role } });
    return Response.json({ member: { email, displayName: email, role, addedAt: now } }, { status: 201 });
  } catch (error) { return apiError(error); }
}

export async function PATCH(request: Request, context: RouteContext) {
  try {
    const auth = await requireApiUser();
    if (!auth) return Response.json({ error: "Sign in is required." }, { status: 401 });
    const { workspaceId } = await context.params;
    const currentRole = await workspaceRole(auth.db, workspaceId, auth.user.email);
    if (!currentRole || !canManageMembers(currentRole)) return Response.json({ error: "You do not have permission to edit workspace user levels." }, { status: 403 });
    const payload = await request.json() as { email?: unknown; role?: unknown };
    const email = typeof payload.email === "string" ? payload.email.trim().toLowerCase().slice(0, 254) : "";
    const role = payload.role;
    if (!email || !email.includes("@")) return Response.json({ error: "Choose a valid workspace user." }, { status: 400 });
    if (!isProjectRole(role) || role === "OWNER") return Response.json({ error: "Select Admin, Designer, Technician, or Viewer access." }, { status: 400 });
    if (email === auth.user.email) return Response.json({ error: "You cannot change your own workspace level." }, { status: 400 });
    const [target] = await auth.db.select({ role: organizationMembers.role }).from(organizationMembers).where(and(eq(organizationMembers.organizationId, workspaceId), eq(organizationMembers.userEmail, email))).limit(1);
    if (!target) return Response.json({ error: "That user is no longer in this workspace." }, { status: 404 });
    if (target.role === "OWNER") return Response.json({ error: "The workspace owner level cannot be changed." }, { status: 400 });
    if (currentRole === "ADMIN" && (target.role === "ADMIN" || role === "ADMIN")) return Response.json({ error: "Only the workspace owner can manage admins." }, { status: 403 });
    await auth.db.update(organizationMembers).set({ role }).where(and(eq(organizationMembers.organizationId, workspaceId), eq(organizationMembers.userEmail, email)));
    const workspaceProjects = await auth.db.select({ id: projects.id }).from(projects).where(eq(projects.organizationId, workspaceId));
    if (workspaceProjects.length) await auth.db.update(projectMembers).set({ role }).where(and(eq(projectMembers.userEmail, email), inArray(projectMembers.projectId, workspaceProjects.map((item) => item.id))));
    return Response.json({ member: { email, role } });
  } catch (error) { return apiError(error); }
}

export async function DELETE(request: Request, context: RouteContext) {
  try {
    const auth = await requireApiUser();
    if (!auth) return Response.json({ error: "Sign in is required." }, { status: 401 });
    const { workspaceId } = await context.params;
    const currentRole = await workspaceRole(auth.db, workspaceId, auth.user.email);
    if (!currentRole || !canManageMembers(currentRole)) return Response.json({ error: "You do not have permission to remove workspace users." }, { status: 403 });
    const email = new URL(request.url).searchParams.get("email")?.trim().toLowerCase().slice(0, 254) || "";
    if (!email || !email.includes("@")) return Response.json({ error: "Choose a valid user to remove." }, { status: 400 });
    if (email === auth.user.email) return Response.json({ error: "You cannot remove your own account." }, { status: 400 });
    const [target] = await auth.db.select({ role: organizationMembers.role }).from(organizationMembers).where(and(eq(organizationMembers.organizationId, workspaceId), eq(organizationMembers.userEmail, email))).limit(1);
    if (!target) return Response.json({ error: "That user is no longer in this workspace." }, { status: 404 });
    if (target.role === "OWNER") return Response.json({ error: "The workspace owner cannot be removed." }, { status: 400 });
    if (currentRole === "ADMIN" && target.role === "ADMIN") return Response.json({ error: "Only the workspace owner can remove another admin." }, { status: 403 });
    const workspaceProjects = await auth.db.select({ id: projects.id }).from(projects).where(eq(projects.organizationId, workspaceId));
    await auth.db.delete(organizationMembers).where(and(eq(organizationMembers.organizationId, workspaceId), eq(organizationMembers.userEmail, email)));
    if (workspaceProjects.length) await auth.db.delete(projectMembers).where(and(eq(projectMembers.userEmail, email), inArray(projectMembers.projectId, workspaceProjects.map((item) => item.id))));
    return Response.json({ ok: true });
  } catch (error) { return apiError(error); }
}

async function workspaceRole(db: ReturnType<typeof getDb>, workspaceId: string, email: string): Promise<ProjectRole | null> {
  const [membership] = await db.select({ role: organizationMembers.role }).from(organizationMembers).where(and(eq(organizationMembers.organizationId, workspaceId), eq(organizationMembers.userEmail, email))).limit(1);
  return isProjectRole(membership?.role) ? membership.role : null;
}
