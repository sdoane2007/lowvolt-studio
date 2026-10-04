import { asc, eq } from "drizzle-orm";
import { organizations, priceBookItems } from "@/db/schema";
import { apiError, getWorkspaceRole, requireApiUser } from "@/app/lib/api";
import { canManagePricing, canViewPricing } from "@/app/lib/access";
import { publicItem } from "@/app/lib/price-book-server";
import { IMPORT_FIELDS, cleanPriceBookItem, itemIdentity, parseAmount, type PriceBookItemInput } from "@/app/lib/price-book";

type RouteContext = { params: Promise<{ workspaceId: string }> };
const MAX_IMPORT_ROWS = 5000;
// D1 limits statements per batch; insert/update one row per statement in chunks.
const BATCH_SIZE = 50;

export async function GET(_request: Request, context: RouteContext) {
  try {
    const auth = await requireApiUser();
    if (!auth) return Response.json({ error: "Sign in is required." }, { status: 401 });
    const { workspaceId } = await context.params;
    const role = await getWorkspaceRole(auth.db, workspaceId, auth.user.email);
    if (!role) return Response.json({ error: "Workspace not found." }, { status: 404 });
    if (!canViewPricing(role)) return Response.json({ error: "Your user level does not include pricing." }, { status: 403 });
    const [workspace] = await auth.db.select({ id: organizations.id, name: organizations.name, laborRate: organizations.laborRate, defaultMarkupPercent: organizations.defaultMarkupPercent }).from(organizations).where(eq(organizations.id, workspaceId)).limit(1);
    const items = await auth.db.select().from(priceBookItems).where(eq(priceBookItems.organizationId, workspaceId)).orderBy(asc(priceBookItems.category), asc(priceBookItems.manufacturer), asc(priceBookItems.model), asc(priceBookItems.description));
    return Response.json({
      role,
      canManage: canManagePricing(role),
      settings: { laborRate: workspace?.laborRate ?? null, defaultMarkupPercent: workspace?.defaultMarkupPercent ?? null },
      items: items.map(publicItem),
    });
  } catch (error) { return apiError(error); }
}

/** Adds one item (`{ item }`) or imports a list (`{ items }`) that updates matching part numbers instead of duplicating them. */
export async function POST(request: Request, context: RouteContext) {
  try {
    const auth = await requireApiUser();
    if (!auth) return Response.json({ error: "Sign in is required." }, { status: 401 });
    const { workspaceId } = await context.params;
    const role = await getWorkspaceRole(auth.db, workspaceId, auth.user.email);
    if (!role || !canManagePricing(role)) return Response.json({ error: "Only workspace owners and admins can change the price book." }, { status: 403 });
    const payload = await request.json() as { item?: unknown; items?: unknown; fields?: unknown };
    const now = Date.now();

    if (payload.item && typeof payload.item === "object") {
      const item = cleanPriceBookItem(payload.item as Record<string, unknown>);
      if (!item) return Response.json({ error: "Enter a part number, model, or description." }, { status: 400 });
      const row = { id: crypto.randomUUID(), organizationId: workspaceId, ...item, createdBy: auth.user.email, createdAt: now, updatedAt: now };
      await auth.db.insert(priceBookItems).values(row);
      return Response.json({ item: publicItem(row) }, { status: 201 });
    }

    if (!Array.isArray(payload.items)) return Response.json({ error: "No price book items were provided." }, { status: 400 });
    if (payload.items.length > MAX_IMPORT_ROWS) return Response.json({ error: `Import up to ${MAX_IMPORT_ROWS.toLocaleString()} rows at a time.` }, { status: 400 });
    const cleaned = payload.items.map(raw => raw && typeof raw === "object" ? cleanPriceBookItem(raw as Record<string, unknown>) : null).filter((item): item is PriceBookItemInput => Boolean(item));
    if (!cleaned.length) return Response.json({ error: "None of the rows had a part number, model, or description." }, { status: 400 });

    const existing = await auth.db.select({ id: priceBookItems.id, partNumber: priceBookItems.partNumber, manufacturer: priceBookItems.manufacturer, model: priceBookItems.model, description: priceBookItems.description }).from(priceBookItems).where(eq(priceBookItems.organizationId, workspaceId));
    const byIdentity = new Map(existing.map(item => [itemIdentity(item), item.id]));
    const pending = new Map<string, { id: string | null; item: PriceBookItemInput }>();
    // Later rows in the same file win, so a sheet with duplicate part numbers imports once.
    for (const item of cleaned) { const identity = itemIdentity(item); pending.set(identity, { id: byIdentity.get(identity) ?? null, item }); }

    // Updates only touch the columns present in the file, so a cost-only vendor sheet keeps existing sell prices and labor.
    const fields = Array.isArray(payload.fields) ? IMPORT_FIELDS.map(({ field }) => field).filter(field => (payload.fields as unknown[]).includes(field)) : null;
    const changes = (item: PriceBookItemInput) => fields ? Object.fromEntries(fields.map(field => [field, item[field]])) as Partial<PriceBookItemInput> : item;
    const statements = [...pending.values()].map(({ id, item }) => id
      ? auth.db.update(priceBookItems).set({ ...changes(item), updatedAt: now }).where(eq(priceBookItems.id, id))
      : auth.db.insert(priceBookItems).values({ id: crypto.randomUUID(), organizationId: workspaceId, ...item, createdBy: auth.user.email, createdAt: now, updatedAt: now }));
    for (let index = 0; index < statements.length; index += BATCH_SIZE) {
      const chunk = statements.slice(index, index + BATCH_SIZE);
      await auth.db.batch(chunk as [typeof chunk[number], ...typeof chunk]);
    }
    const updated = [...pending.values()].filter(entry => entry.id).length;
    return Response.json({ added: pending.size - updated, updated, skipped: payload.items.length - cleaned.length, merged: cleaned.length - pending.size });
  } catch (error) { return apiError(error); }
}

/** Saves the workspace labor rate and default markup. */
export async function PATCH(request: Request, context: RouteContext) {
  try {
    const auth = await requireApiUser();
    if (!auth) return Response.json({ error: "Sign in is required." }, { status: 401 });
    const { workspaceId } = await context.params;
    const role = await getWorkspaceRole(auth.db, workspaceId, auth.user.email);
    if (!role || !canManagePricing(role)) return Response.json({ error: "Only workspace owners and admins can change pricing settings." }, { status: 403 });
    const payload = await request.json() as { laborRate?: unknown; defaultMarkupPercent?: unknown };
    const settings = { laborRate: optionalAmount(payload.laborRate, 10_000), defaultMarkupPercent: optionalAmount(payload.defaultMarkupPercent, 1_000) };
    if (settings.laborRate === undefined || settings.defaultMarkupPercent === undefined) return Response.json({ error: "Enter a labor rate up to $10,000 and a markup up to 1,000%." }, { status: 400 });
    await auth.db.update(organizations).set(settings).where(eq(organizations.id, workspaceId));
    return Response.json({ settings });
  } catch (error) { return apiError(error); }
}

/** Blank clears the value (null); anything that is not a valid amount is rejected (undefined). */
function optionalAmount(value: unknown, max: number) {
  if (value == null || value === "") return null;
  return parseAmount(value, max) ?? undefined;
}

