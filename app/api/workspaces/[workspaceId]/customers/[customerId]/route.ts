import { and, desc, eq } from "drizzle-orm";
import { customers, projects } from "@/db/schema";
import { apiError, getWorkspaceRole, requireApiUser } from "@/app/lib/api";
import { canEdit } from "@/app/lib/access";
import { cleanCustomer, customerProblem, findCustomerByName } from "@/app/lib/customers";
import { findWorkspaceCustomer, listCustomerSites, workspaceCustomerNames } from "@/app/lib/customers-server";

type RouteContext = { params: Promise<{ workspaceId: string; customerId: string }> };

export const dynamic = "force-dynamic";

/** One customer, their sites, and every job filed under them, newest first. */
export async function GET(_request: Request, context: RouteContext) {
  try {
    const auth = await requireApiUser();
    if (!auth) return Response.json({ error: "Sign in is required." }, { status: 401 });
    const { workspaceId, customerId } = await context.params;
    const role = await getWorkspaceRole(auth.db, workspaceId, auth.user.email);
    if (!role) return Response.json({ error: "Workspace not found." }, { status: 404 });
    const customer = await findWorkspaceCustomer(auth.db, workspaceId, customerId);
    if (!customer) return Response.json({ error: "Customer not found." }, { status: 404 });
    const jobs = await auth.db.select({ id: projects.id, siteId: projects.siteId, name: projects.name, siteName: projects.siteName, address: projects.address, status: projects.status, createdAt: projects.createdAt, updatedAt: projects.updatedAt })
      .from(projects).where(and(eq(projects.customerId, customerId), eq(projects.organizationId, workspaceId))).orderBy(desc(projects.updatedAt));
    return Response.json({ role, canManage: canEdit(role), customer, sites: await listCustomerSites(auth.db, customerId), jobs });
  } catch (error) { return apiError(error); }
}

/** Edits a customer (`{ customer }`) or archives/restores it (`{ archived }`). Customers are never deleted, so job history is kept. */
export async function PATCH(request: Request, context: RouteContext) {
  try {
    const auth = await requireApiUser();
    if (!auth) return Response.json({ error: "Sign in is required." }, { status: 401 });
    const { workspaceId, customerId } = await context.params;
    const role = await getWorkspaceRole(auth.db, workspaceId, auth.user.email);
    if (!role || !canEdit(role)) return Response.json({ error: "Owner, Admin, or Designer access is required to change customers." }, { status: 403 });
    const current = await findWorkspaceCustomer(auth.db, workspaceId, customerId);
    if (!current) return Response.json({ error: "Customer not found." }, { status: 404 });
    const payload = await request.json() as { customer?: unknown; archived?: unknown };
    const now = Date.now();

    if (typeof payload.archived === "boolean") {
      if (!payload.archived) {
        const clash = findCustomerByName((await workspaceCustomerNames(auth.db, workspaceId)).filter(item => item.id !== customerId), current.name);
        if (clash) return Response.json({ error: `Another active customer is already named “${clash.name}”. Rename one of them first.` }, { status: 409 });
      }
      await auth.db.update(customers).set({ archived: payload.archived, updatedAt: now }).where(and(eq(customers.id, customerId), eq(customers.organizationId, workspaceId)));
      return Response.json({ customer: { ...current, archived: payload.archived, updatedAt: now } });
    }

    const input = cleanCustomer(payload.customer);
    if (!input) return Response.json({ error: "Enter the customer's name." }, { status: 400 });
    const problem = customerProblem(input);
    if (problem) return Response.json({ error: problem }, { status: 400 });
    const clash = findCustomerByName((await workspaceCustomerNames(auth.db, workspaceId)).filter(item => item.id !== customerId), input.name);
    if (clash && !current.archived) return Response.json({ error: `Another customer is already named “${clash.name}”.` }, { status: 409 });
    await auth.db.update(customers).set({ ...input, updatedAt: now }).where(and(eq(customers.id, customerId), eq(customers.organizationId, workspaceId)));
    return Response.json({ customer: { ...current, ...input, updatedAt: now } });
  } catch (error) { return apiError(error); }
}
