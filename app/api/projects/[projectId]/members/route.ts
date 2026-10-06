import { and, eq, inArray } from "drizzle-orm";
import { organizationMembers, projectMembers, projects, users } from "@/db/schema";
import { apiError, getProjectRole, requireApiUser } from "@/app/lib/api";
import { canManageMembers, isProjectRole, isValidEmail } from "@/app/lib/access";

type RouteContext = { params: Promise<{ projectId: string }> };

export async function POST(request: Request, context: RouteContext) {
  try {
    const auth = await requireApiUser();
    if (!auth) return Response.json({ error: "Sign in is required." }, { status: 401 });
    const { projectId } = await context.params;
    const currentRole = await getProjectRole(auth.db, projectId, auth.user.email) || undefined;
    if (!currentRole || !canManageMembers(currentRole)) return Response.json({ error: "You do not have permission to manage project users." }, { status: 403 });

    const payload = (await request.json()) as { email?: unknown; role?: unknown };
    const email = typeof payload.email === "string" ? payload.email.trim().toLowerCase().slice(0, 254) : "";
    const role = payload.role;
    if (!isValidEmail(email)) return Response.json({ error: "Enter a valid user email." }, { status: 400 });
    if (!isProjectRole(role)) return Response.json({ error: "Select a valid user level." }, { status: 400 });
    if (role === "OWNER") return Response.json({ error: "Project ownership cannot be assigned from this screen." }, { status: 400 });
    if (currentRole === "ADMIN" && role === "ADMIN") return Response.json({ error: "Only the owner can add another admin." }, { status: 403 });

    const [project] = await auth.db.select({ organizationId: projects.organizationId }).from(projects).where(eq(projects.id, projectId)).limit(1);
    if (!project) return Response.json({ error: "Project not found." }, { status: 404 });

    // Adding must never change an existing user's level. Without this check, an Admin could
    // "add" the Owner or another Admin with a lower role and overwrite their access.
    const [existingProjectMember] = await auth.db.select({ role: projectMembers.role }).from(projectMembers).where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.userEmail, email))).limit(1);
    const [existingWorkspaceMember] = project.organizationId
      ? await auth.db.select({ role: organizationMembers.role }).from(organizationMembers).where(and(eq(organizationMembers.organizationId, project.organizationId), eq(organizationMembers.userEmail, email))).limit(1)
      : [];
    if (existingProjectMember || existingWorkspaceMember) {
      return Response.json({ error: "This user already has access. Change their user level instead." }, { status: 409 });
    }

    const now = Date.now();
    // lastSeenAt 0 so the user's workspace setup runs on their first sign-in.
    await auth.db.insert(users).values({ email, displayName: email, createdAt: now, lastSeenAt: 0 }).onConflictDoNothing({ target: users.email });
    await auth.db.insert(projectMembers).values({ projectId, userEmail: email, role, addedAt: now });
    if (project.organizationId) await auth.db.insert(organizationMembers).values({ organizationId: project.organizationId, userEmail: email, role, addedAt: now }).onConflictDoNothing({ target: [organizationMembers.organizationId, organizationMembers.userEmail] });
    return Response.json({ member: { email, displayName: email, role, addedAt: now } }, { status: 201 });
  } catch (error) { return apiError(error); }
}

export async function PATCH(request: Request, context: RouteContext) {
  try {
    const auth = await requireApiUser();
    if (!auth) return Response.json({ error: "Sign in is required." }, { status: 401 });
    const { projectId } = await context.params;
    const currentRole = await getProjectRole(auth.db, projectId, auth.user.email) || undefined;
    if (!currentRole || !canManageMembers(currentRole)) return Response.json({ error: "You do not have permission to edit user levels." }, { status: 403 });
    const payload = await request.json() as { email?: unknown; role?: unknown };
    const email = typeof payload.email === "string" ? payload.email.trim().toLowerCase().slice(0, 254) : "";
    const role = payload.role;
    if (!isValidEmail(email)) return Response.json({ error: "Choose a valid user." }, { status: 400 });
    if (!isProjectRole(role) || role === "OWNER") return Response.json({ error: "Select Admin, Designer, Technician, or Viewer access." }, { status: 400 });
    if (email === auth.user.email) return Response.json({ error: "You cannot change your own user level." }, { status: 400 });
    const [project] = await auth.db.select({ organizationId: projects.organizationId }).from(projects).where(eq(projects.id, projectId)).limit(1);
    if (!project) return Response.json({ error: "Project not found." }, { status: 404 });
    if (project.organizationId) {
      const [target] = await auth.db.select({ role: organizationMembers.role }).from(organizationMembers).where(and(eq(organizationMembers.organizationId, project.organizationId), eq(organizationMembers.userEmail, email))).limit(1);
      if (!target) return Response.json({ error: "That user is no longer in this company workspace." }, { status: 404 });
      if (target.role === "OWNER") return Response.json({ error: "The workspace owner level cannot be changed." }, { status: 400 });
      if (currentRole === "ADMIN" && (target.role === "ADMIN" || role === "ADMIN")) return Response.json({ error: "Only the workspace owner can manage admins." }, { status: 403 });
      await auth.db.update(organizationMembers).set({ role }).where(and(eq(organizationMembers.organizationId, project.organizationId), eq(organizationMembers.userEmail, email)));
      const workspaceProjects = await auth.db.select({ id: projects.id }).from(projects).where(eq(projects.organizationId, project.organizationId));
      if (workspaceProjects.length) await auth.db.update(projectMembers).set({ role }).where(and(eq(projectMembers.userEmail, email), inArray(projectMembers.projectId, workspaceProjects.map((item) => item.id))));
    } else {
      const [target] = await auth.db.select({ role: projectMembers.role }).from(projectMembers).where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.userEmail, email))).limit(1);
      if (!target) return Response.json({ error: "That user is no longer assigned to this project." }, { status: 404 });
      if (target.role === "OWNER") return Response.json({ error: "The project owner level cannot be changed." }, { status: 400 });
      if (currentRole === "ADMIN" && (target.role === "ADMIN" || role === "ADMIN")) return Response.json({ error: "Only the project owner can manage admins." }, { status: 403 });
      await auth.db.update(projectMembers).set({ role }).where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.userEmail, email)));
    }
    return Response.json({ member: { email, role } });
  } catch (error) { return apiError(error); }
}

export async function DELETE(request: Request, context: RouteContext) {
  try {
    const auth = await requireApiUser();
    if (!auth) return Response.json({ error: "Sign in is required." }, { status: 401 });
    const { projectId } = await context.params;
    const currentRole = await getProjectRole(auth.db, projectId, auth.user.email) || undefined;
    if (!currentRole || !canManageMembers(currentRole)) return Response.json({ error: "You do not have permission to remove project users." }, { status: 403 });

    const email = new URL(request.url).searchParams.get("email")?.trim().toLowerCase().slice(0, 254) || "";
    if (!isValidEmail(email)) return Response.json({ error: "Choose a valid user to remove." }, { status: 400 });
    if (email === auth.user.email) return Response.json({ error: "You cannot remove your own account." }, { status: 400 });

    const [project] = await auth.db.select({ organizationId: projects.organizationId }).from(projects).where(eq(projects.id, projectId)).limit(1);
    if (!project) return Response.json({ error: "Project not found." }, { status: 404 });
    if (project.organizationId) {
      const [target] = await auth.db.select({ role: organizationMembers.role }).from(organizationMembers).where(and(eq(organizationMembers.organizationId, project.organizationId), eq(organizationMembers.userEmail, email))).limit(1);
      if (target?.role === "OWNER") return Response.json({ error: "The workspace owner cannot be removed." }, { status: 400 });
      if (currentRole === "ADMIN" && target?.role === "ADMIN") return Response.json({ error: "Only the workspace owner can remove another admin." }, { status: 403 });
      const workspaceProjects = await auth.db.select({ id: projects.id }).from(projects).where(eq(projects.organizationId, project.organizationId));
      await auth.db.delete(organizationMembers).where(and(eq(organizationMembers.organizationId, project.organizationId), eq(organizationMembers.userEmail, email)));
      if (workspaceProjects.length) await auth.db.delete(projectMembers).where(and(eq(projectMembers.userEmail, email), inArray(projectMembers.projectId, workspaceProjects.map((item) => item.id))));
    } else {
      const [target] = await auth.db.select({ role: projectMembers.role }).from(projectMembers).where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.userEmail, email))).limit(1);
      if (target?.role === "OWNER") return Response.json({ error: "The project owner cannot be removed." }, { status: 400 });
      if (currentRole === "ADMIN" && target?.role === "ADMIN") return Response.json({ error: "Only the project owner can remove another admin." }, { status: 403 });
      await auth.db.delete(projectMembers).where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.userEmail, email)));
    }
    return Response.json({ ok: true });
  } catch (error) { return apiError(error); }
}
