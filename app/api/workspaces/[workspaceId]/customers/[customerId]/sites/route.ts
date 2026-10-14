import { customerSites } from "@/db/schema";
import { apiError, getWorkspaceRole, requireApiUser } from "@/app/lib/api";
import { canEdit } from "@/app/lib/access";
import { cleanSite, findSite } from "@/app/lib/customer-sites";
import { findWorkspaceCustomer, listCustomerSites } from "@/app/lib/customers-server";

type RouteContext = { params: Promise<{ workspaceId: string; customerId: string }> };

export const dynamic = "force-dynamic";

/** A customer's sites with their job counts. Any workspace member can view. */
export async function GET(_request: Request, context: RouteContext) {
  try {
    const auth = await requireApiUser();
    if (!auth) return Response.json({ error: "Sign in is required." }, { status: 401 });
    const { workspaceId, customerId } = await context.params;
    const role = await getWorkspaceRole(auth.db, workspaceId, auth.user.email);
    if (!role) return Response.json({ error: "Workspace not found." }, { status: 404 });
    if (!await findWorkspaceCustomer(auth.db, workspaceId, customerId)) return Response.json({ error: "Customer not found." }, { status: 404 });
    return Response.json({ sites: await listCustomerSites(auth.db, customerId) });
  } catch (error) { return apiError(error); }
}

/** Adds a site to a customer. A second active site with the same name and address is refused. */
export async function POST(request: Request, context: RouteContext) {
  try {
    const auth = await requireApiUser();
    if (!auth) return Response.json({ error: "Sign in is required." }, { status: 401 });
    const { workspaceId, customerId } = await context.params;
    const role = await getWorkspaceRole(auth.db, workspaceId, auth.user.email);
    if (!role || !canEdit(role)) return Response.json({ error: "Owner, Admin, or Designer access is required to add sites." }, { status: 403 });
    const customer = await findWorkspaceCustomer(auth.db, workspaceId, customerId);
    if (!customer) return Response.json({ error: "Customer not found." }, { status: 404 });
    if (customer.archived) return Response.json({ error: "Restore this customer before adding sites." }, { status: 400 });
    const payload = await request.json() as { site?: unknown };
    const input = cleanSite(payload.site);
    if (!input) return Response.json({ error: "Enter the site's name or address." }, { status: 400 });
    const sites = await listCustomerSites(auth.db, customerId);
    const existing = findSite(sites, input.name, input.address);
    if (existing) return Response.json({ error: `${customer.name} already has this site.`, siteId: existing.id }, { status: 409 });
    const now = Date.now();
    const row = { id: crypto.randomUUID(), organizationId: workspaceId, customerId, ...input, archived: false, createdBy: auth.user.email, createdAt: now, updatedAt: now };
    await auth.db.insert(customerSites).values(row);
    return Response.json({ site: { id: row.id, customerId, ...input, archived: false, createdAt: now, updatedAt: now, jobCount: 0 } }, { status: 201 });
  } catch (error) { return apiError(error); }
}
