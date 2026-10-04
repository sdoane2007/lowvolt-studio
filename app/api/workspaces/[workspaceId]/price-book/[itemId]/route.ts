import { and, eq } from "drizzle-orm";
import { priceBookItems } from "@/db/schema";
import { apiError, getWorkspaceRole, requireApiUser } from "@/app/lib/api";
import { canManagePricing } from "@/app/lib/access";
import { cleanPriceBookItem } from "@/app/lib/price-book";
import { publicItem } from "@/app/lib/price-book-server";

type RouteContext = { params: Promise<{ workspaceId: string; itemId: string }> };

async function authorize(context: RouteContext) {
  const auth = await requireApiUser();
  if (!auth) return { response: Response.json({ error: "Sign in is required." }, { status: 401 }) };
  const { workspaceId, itemId } = await context.params;
  const role = await getWorkspaceRole(auth.db, workspaceId, auth.user.email);
  if (!role || !canManagePricing(role)) return { response: Response.json({ error: "Only workspace owners and admins can change the price book." }, { status: 403 }) };
  const where = and(eq(priceBookItems.id, itemId), eq(priceBookItems.organizationId, workspaceId));
  const [existing] = await auth.db.select().from(priceBookItems).where(where).limit(1);
  if (!existing) return { response: Response.json({ error: "That price book item no longer exists." }, { status: 404 }) };
  return { auth, where, existing };
}

export async function PATCH(request: Request, context: RouteContext) {
  try {
    const result = await authorize(context);
    if ("response" in result) return result.response;
    const payload = await request.json() as { item?: unknown };
    if (!payload.item || typeof payload.item !== "object") return Response.json({ error: "No changes were provided." }, { status: 400 });
    // Merge so a partial update (for example, only toggling active) keeps the other fields.
    const item = cleanPriceBookItem({ ...publicItem(result.existing), ...payload.item as Record<string, unknown> });
    if (!item) return Response.json({ error: "Enter a part number, model, or description." }, { status: 400 });
    const updatedAt = Date.now();
    await result.auth.db.update(priceBookItems).set({ ...item, updatedAt }).where(result.where);
    return Response.json({ item: publicItem({ ...result.existing, ...item, updatedAt }) });
  } catch (error) { return apiError(error); }
}

export async function DELETE(_request: Request, context: RouteContext) {
  try {
    const result = await authorize(context);
    if ("response" in result) return result.response;
    await result.auth.db.delete(priceBookItems).where(result.where);
    return Response.json({ ok: true });
  } catch (error) { return apiError(error); }
}
