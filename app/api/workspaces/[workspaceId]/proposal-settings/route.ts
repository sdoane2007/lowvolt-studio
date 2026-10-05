import { eq } from "drizzle-orm";
import { organizations, proposalSettings } from "@/db/schema";
import { apiError, getWorkspaceRole, requireApiUser } from "@/app/lib/api";
import { canManagePricing } from "@/app/lib/access";
import { cleanSettings } from "@/app/lib/proposal";

type RouteContext = { params: Promise<{ workspaceId: string }> };

export const dynamic = "force-dynamic";

/** Saves the workspace proposal defaults: company contact block, boilerplate text, tax, and deposit. Owners and admins only. */
export async function PUT(request: Request, context: RouteContext) {
  try {
    const auth = await requireApiUser();
    if (!auth) return Response.json({ error: "Sign in is required." }, { status: 401 });
    const { workspaceId } = await context.params;
    const role = await getWorkspaceRole(auth.db, workspaceId, auth.user.email);
    if (!role || !canManagePricing(role)) return Response.json({ error: "Only workspace owners and admins can change company proposal settings." }, { status: 403 });
    const [workspace] = await auth.db.select({ name: organizations.name }).from(organizations).where(eq(organizations.id, workspaceId)).limit(1);
    if (!workspace) return Response.json({ error: "Workspace not found." }, { status: 404 });
    const payload = await request.json() as { settings?: unknown };
    if (!payload.settings || typeof payload.settings !== "object") return Response.json({ error: "The proposal settings are missing." }, { status: 400 });
    const settings = cleanSettings(payload.settings, workspace.name);
    const now = Date.now();
    const settingsJson = JSON.stringify(settings);
    await auth.db.insert(proposalSettings).values({ organizationId: workspaceId, settingsJson, updatedBy: auth.user.email, updatedAt: now })
      .onConflictDoUpdate({ target: proposalSettings.organizationId, set: { settingsJson, updatedBy: auth.user.email, updatedAt: now } });
    return Response.json({ settings });
  } catch (error) { return apiError(error); }
}
