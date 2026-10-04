import { and, eq } from "drizzle-orm";
import { customers } from "@/db/schema";
import { apiError, requireWorkspaceAccess } from "@/app/lib/api";
import { canManagePricing, canViewPricing } from "@/app/lib/access";
import { cleanCustomer } from "@/app/lib/customer";

type RouteContext = { params: Promise<{ workspaceId: string; customerId: string }> };

export async function PATCH(request: Request, context: RouteContext) {
  try {
    const { workspaceId, customerId } = await context.params;
    const auth = await requireWorkspaceAccess(workspaceId, canViewPricing, "Customers are limited to office users.");
    if ("response" in auth) return auth.response;
    const where = and(eq(customers.id, customerId), eq(customers.organizationId, workspaceId));
    const [existing] = await auth.db.select().from(customers).where(where).limit(1);
    if (!existing) return Response.json({ error: "That customer no longer exists." }, { status: 404 });
    const payload = await request.json() as { customer?: Record<string, unknown> };
    const customer = cleanCustomer({ ...existing, ...payload.customer });
    if (!customer) return Response.json({ error: "Enter the customer name." }, { status: 400 });
    const updatedAt = Date.now();
    await auth.db.update(customers).set({ ...customer, updatedAt }).where(where);
    return Response.json({ customer: { id: customerId, ...customer, updatedAt } });
  } catch (error) { return apiError(error); }
}

export async function DELETE(_request: Request, context: RouteContext) {
  try {
    const { workspaceId, customerId } = await context.params;
    const auth = await requireWorkspaceAccess(workspaceId, canManagePricing, "Only workspace owners and admins can delete customers.");
    if ("response" in auth) return auth.response;
    // Proposals keep their content; their customer link is cleared by the foreign key.
    await auth.db.delete(customers).where(and(eq(customers.id, customerId), eq(customers.organizationId, workspaceId)));
    return Response.json({ ok: true });
  } catch (error) { return apiError(error); }
}
