import { asc, eq } from "drizzle-orm";
import { customers } from "@/db/schema";
import { apiError, requireWorkspaceAccess } from "@/app/lib/api";
import { canViewPricing } from "@/app/lib/access";
import { cleanCustomer } from "@/app/lib/customer";

type RouteContext = { params: Promise<{ workspaceId: string }> };
const DENIED = "Customers are limited to office users.";

export async function GET(_request: Request, context: RouteContext) {
  try {
    const { workspaceId } = await context.params;
    const auth = await requireWorkspaceAccess(workspaceId, canViewPricing, DENIED);
    if ("response" in auth) return auth.response;
    const rows = await auth.db.select().from(customers).where(eq(customers.organizationId, workspaceId)).orderBy(asc(customers.name));
    return Response.json({ customers: rows.map(publicCustomer) });
  } catch (error) { return apiError(error); }
}

export async function POST(request: Request, context: RouteContext) {
  try {
    const { workspaceId } = await context.params;
    const auth = await requireWorkspaceAccess(workspaceId, canViewPricing, DENIED);
    if ("response" in auth) return auth.response;
    const payload = await request.json() as { customer?: Record<string, unknown> };
    const customer = cleanCustomer(payload.customer || {});
    if (!customer) return Response.json({ error: "Enter the customer name." }, { status: 400 });
    const now = Date.now();
    const row = { id: crypto.randomUUID(), organizationId: workspaceId, ...customer, createdBy: auth.user.email, createdAt: now, updatedAt: now };
    await auth.db.insert(customers).values(row);
    return Response.json({ customer: publicCustomer(row) }, { status: 201 });
  } catch (error) { return apiError(error); }
}

function publicCustomer(row: typeof customers.$inferSelect) {
  return { id: row.id, name: row.name, contactName: row.contactName, email: row.email, phone: row.phone, address: row.address, notes: row.notes, updatedAt: row.updatedAt };
}
