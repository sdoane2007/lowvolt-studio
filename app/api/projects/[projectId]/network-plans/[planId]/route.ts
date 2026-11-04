import { eq } from "drizzle-orm";
import { networkPlans, projects } from "@/db/schema";
import { apiError } from "@/app/lib/api";
import { canEdit } from "@/app/lib/access";
import { cleanDesign } from "@/app/lib/network-design";
import { cleanPlanName, parseDesign, planScope, requireProjectAccess, touchProject } from "@/app/lib/network-plan-server";

type RouteContext = { params: Promise<{ projectId: string; planId: string }> };
const MAX_BYTES = 1_000_000;

export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: RouteContext) {
  try {
    const { projectId, planId } = await context.params;
    const auth = await requireProjectAccess(projectId);
    if ("response" in auth) return auth.response;
    const [row] = await auth.db.select().from(networkPlans).where(planScope(projectId, planId)).limit(1);
    if (!row) return Response.json({ error: "Network plan not found." }, { status: 404 });
    const [project] = await auth.db.select({ name: projects.name }).from(projects).where(eq(projects.id, projectId)).limit(1);
    return Response.json({ projectName: project?.name ?? "", plan: { id: row.id, name: row.name, design: parseDesign(row.designJson), updatedAt: row.updatedAt, updatedBy: row.updatedBy }, canEdit: canEdit(auth.role) });
  } catch (error) { return apiError(error); }
}

/** Saves the name and/or design. `baseUpdatedAt` must match the stored version so two editors cannot silently overwrite each other. */
export async function PUT(request: Request, context: RouteContext) {
  try {
    const { projectId, planId } = await context.params;
    const auth = await requireProjectAccess(projectId);
    if ("response" in auth) return auth.response;
    if (!canEdit(auth.role)) return Response.json({ error: "Owner, Admin, or Designer access is required to change network plans." }, { status: 403 });
    const body = await request.text();
    if (body.length > MAX_BYTES) return Response.json({ error: "This network plan is too large to save." }, { status: 413 });
    const payload = JSON.parse(body) as { name?: unknown; design?: unknown; baseUpdatedAt?: unknown };
    const [existing] = await auth.db.select({ updatedAt: networkPlans.updatedAt, updatedBy: networkPlans.updatedBy }).from(networkPlans).where(planScope(projectId, planId)).limit(1);
    if (!existing) return Response.json({ error: "Network plan not found." }, { status: 404 });
    if (existing.updatedAt !== payload.baseUpdatedAt) return Response.json({ error: `${existing.updatedBy} saved changes to this plan after you opened it. Reload to see them before saving again.`, conflict: true }, { status: 409 });
    const updatedAt = Math.max(Date.now(), existing.updatedAt + 1);
    const changes: Partial<typeof networkPlans.$inferInsert> = { updatedAt, updatedBy: auth.user.email };
    if ("name" in payload) changes.name = cleanPlanName(payload.name) || "Network plan";
    if ("design" in payload) changes.designJson = JSON.stringify(cleanDesign(payload.design));
    await auth.db.update(networkPlans).set(changes).where(planScope(projectId, planId));
    await touchProject(auth.db, projectId, updatedAt);
    return Response.json({ updatedAt, updatedBy: auth.user.email, name: changes.name });
  } catch (error) {
    if (error instanceof SyntaxError) return Response.json({ error: "The network plan could not be read." }, { status: 400 });
    return apiError(error);
  }
}

export async function DELETE(_request: Request, context: RouteContext) {
  try {
    const { projectId, planId } = await context.params;
    const auth = await requireProjectAccess(projectId);
    if ("response" in auth) return auth.response;
    if (!canEdit(auth.role)) return Response.json({ error: "Owner, Admin, or Designer access is required to delete network plans." }, { status: 403 });
    await auth.db.delete(networkPlans).where(planScope(projectId, planId));
    await touchProject(auth.db, projectId, Date.now());
    return Response.json({ ok: true });
  } catch (error) { return apiError(error); }
}
