import { and, eq } from "drizzle-orm";
import { installJobs, projects } from "@/db/schema";
import { apiError, getProjectRole, requireApiUser } from "@/app/lib/api";
import { canEdit, canUpdateDeviceStatus } from "@/app/lib/access";
import { applyPicked, cleanInstallPatch, nextInstallStatus } from "@/app/lib/install-jobs";
import { ensureInstallJob, findInstallJob, jobMemberEmails } from "@/app/lib/install-server";

type RouteContext = { params: Promise<{ projectId: string }> };

export const dynamic = "force-dynamic";

async function projectFor(auth: NonNullable<Awaited<ReturnType<typeof requireApiUser>>>, projectId: string) {
  const role = await getProjectRole(auth.db, projectId, auth.user.email);
  if (!role) return null;
  const [project] = await auth.db.select({ id: projects.id, organizationId: projects.organizationId }).from(projects).where(eq(projects.id, projectId)).limit(1);
  return project ? { role, project } : null;
}

/** The project's install job (or null), and what the current user may change. Everyone on the job can view it. */
export async function GET(_request: Request, context: RouteContext) {
  try {
    const auth = await requireApiUser();
    if (!auth) return Response.json({ error: "Sign in is required." }, { status: 401 });
    const { projectId } = await context.params;
    const found = await projectFor(auth, projectId);
    if (!found) return Response.json({ error: "Project not found or not shared with you." }, { status: 404 });
    return Response.json({ installJob: await findInstallJob(auth.db, projectId), canManage: canEdit(found.role), canUpdate: canUpdateDeviceStatus(found.role) });
  } catch (error) { return apiError(error); }
}

/** Starts the install job by hand, for jobs that were not bid in the app. Approving the proposal does this automatically. */
export async function POST(_request: Request, context: RouteContext) {
  try {
    const auth = await requireApiUser();
    if (!auth) return Response.json({ error: "Sign in is required." }, { status: 401 });
    const { projectId } = await context.params;
    const found = await projectFor(auth, projectId);
    if (!found) return Response.json({ error: "Project not found or not shared with you." }, { status: 404 });
    if (!canEdit(found.role)) return Response.json({ error: "Owner, Admin, or Designer access is required to start an install job." }, { status: 403 });
    if (!found.project.organizationId) return Response.json({ error: "Install jobs are available for projects in a company workspace." }, { status: 400 });
    const { job } = await ensureInstallJob(auth.db, { projectId, organizationId: found.project.organizationId, createdBy: auth.user.email });
    return Response.json({ installJob: job }, { status: 201 });
  } catch (error) { return apiError(error); }
}

/** Updates status, notes, and the pick list (technicians and office), or the date and crew (office only). */
export async function PATCH(request: Request, context: RouteContext) {
  try {
    const auth = await requireApiUser();
    if (!auth) return Response.json({ error: "Sign in is required." }, { status: 401 });
    const { projectId } = await context.params;
    const found = await projectFor(auth, projectId);
    if (!found) return Response.json({ error: "Project not found or not shared with you." }, { status: 404 });
    if (!canUpdateDeviceStatus(found.role)) return Response.json({ error: "Technician access is required to update the install job." }, { status: 403 });
    const current = await findInstallJob(auth.db, projectId);
    if (!current) return Response.json({ error: "This project has no install job yet." }, { status: 404 });
    const patch = cleanInstallPatch(await request.json(), { office: canEdit(found.role), memberEmails: await jobMemberEmails(auth.db, found.project) });
    if ("error" in patch) return Response.json({ error: patch.error }, { status: 400 });
    const now = Date.now();
    const status = nextInstallStatus(current.status, patch);
    const changes: Partial<typeof installJobs.$inferInsert> = { status, updatedAt: now };
    if (status === "COMPLETE" && current.status !== "COMPLETE") changes.completedAt = now;
    if (status !== "COMPLETE") changes.completedAt = null;
    if (patch.scheduledDate !== undefined) changes.scheduledDate = patch.scheduledDate;
    if (patch.techEmails) changes.techEmailsJson = JSON.stringify(patch.techEmails);
    if (patch.notes !== undefined) changes.notes = patch.notes;
    if (patch.picked) changes.pickedJson = JSON.stringify(applyPicked(current.picked, patch.picked));
    // Only write if nobody saved in between; otherwise pick-list ticks from another phone would be lost.
    const saved = await auth.db.update(installJobs).set(changes).where(and(eq(installJobs.projectId, projectId), eq(installJobs.updatedAt, current.updatedAt))).returning({ id: installJobs.id });
    if (!saved.length) return Response.json({ error: "Someone else just updated this install job. Reload and try again." }, { status: 409 });
    await auth.db.update(projects).set({ updatedAt: now }).where(eq(projects.id, projectId));
    return Response.json({ installJob: await findInstallJob(auth.db, projectId) });
  } catch (error) { return apiError(error); }
}
