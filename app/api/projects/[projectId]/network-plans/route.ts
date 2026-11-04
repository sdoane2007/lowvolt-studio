import { asc, eq } from "drizzle-orm";
import { networkPlans } from "@/db/schema";
import { apiError } from "@/app/lib/api";
import { canEdit } from "@/app/lib/access";
import { emptyDesign, rackSummary } from "@/app/lib/network-design";
import { cleanPlanName, parseDesign, requireProjectAccess, touchProject } from "@/app/lib/network-plan-server";

type RouteContext = { params: Promise<{ projectId: string }> };

export const dynamic = "force-dynamic";

/** The project's network plans with a short summary of each. Everyone on the project can view them. */
export async function GET(_request: Request, context: RouteContext) {
  try {
    const { projectId } = await context.params;
    const auth = await requireProjectAccess(projectId);
    if ("response" in auth) return auth.response;
    const rows = await auth.db.select().from(networkPlans).where(eq(networkPlans.projectId, projectId)).orderBy(asc(networkPlans.createdAt));
    const plans = rows.map(row => {
      const design = parseDesign(row.designJson);
      return {
        id: row.id, name: row.name, updatedAt: row.updatedAt, updatedBy: row.updatedBy,
        floors: design.floors.length, rooms: design.rooms.length, racks: design.racks.length, devices: design.devices.length, links: design.links.length,
        problems: design.racks.reduce((sum, rack) => sum + rackSummary(rack, design.devices).problems.length, 0),
      };
    });
    return Response.json({ plans, canEdit: canEdit(auth.role) });
  } catch (error) { return apiError(error); }
}

/** Adds a network plan to the project, like adding a print. */
export async function POST(request: Request, context: RouteContext) {
  try {
    const { projectId } = await context.params;
    const auth = await requireProjectAccess(projectId);
    if ("response" in auth) return auth.response;
    if (!canEdit(auth.role)) return Response.json({ error: "Owner, Admin, or Designer access is required to add network plans." }, { status: 403 });
    const payload = await request.json().catch(() => ({})) as { name?: unknown };
    const now = Date.now(), id = crypto.randomUUID();
    const name = cleanPlanName(payload.name) || "Network plan";
    await auth.db.insert(networkPlans).values({ id, projectId, name, designJson: JSON.stringify(emptyDesign()), createdBy: auth.user.email, createdAt: now, updatedBy: auth.user.email, updatedAt: now });
    await touchProject(auth.db, projectId, now);
    return Response.json({ plan: { id, name } }, { status: 201 });
  } catch (error) { return apiError(error); }
}
