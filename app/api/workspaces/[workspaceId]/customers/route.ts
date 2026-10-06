import { asc, eq } from "drizzle-orm";
import { customers } from "@/db/schema";
import { apiError, getWorkspaceRole, requireApiUser } from "@/app/lib/api";
import { canEdit } from "@/app/lib/access";
import { cleanCustomer, customerProblem, findCustomerByName } from "@/app/lib/customers";
import { customerColumns, publicCustomer, workspaceCustomerNames } from "@/app/lib/customers-server";

type RouteContext = { params: Promise<{ workspaceId: string }> };

export const dynamic = "force-dynamic";

/** Lists the workspace's customers (active and archived) with their job counts. Any workspace member can view. */
export async function GET(_request: Request, context: RouteContext) {
  try {
    const auth = await requireApiUser();
    if (!auth) return Response.json({ error: "Sign in is required." }, { status: 401 });
    const { workspaceId } = await context.params;
    const role = await getWorkspaceRole(auth.db, workspaceId, auth.user.email);
    if (!role) return Response.json({ error: "Workspace not found." }, { status: 404 });
    const rows = await auth.db.select(customerColumns).from(customers).where(eq(customers.organizationId, workspaceId)).orderBy(asc(customers.name));
    return Response.json({ role, canManage: canEdit(role), customers: rows.map(publicCustomer) });
  } catch (error) { return apiError(error); }
}

/** Creates a customer. Owners, admins, and designers only. A second active customer with the same name is refused. */
export async function POST(request: Request, context: RouteContext) {
  try {
    const auth = await requireApiUser();
    if (!auth) return Response.json({ error: "Sign in is required." }, { status: 401 });
    const { workspaceId } = await context.params;
    const role = await getWorkspaceRole(auth.db, workspaceId, auth.user.email);
    if (!role || !canEdit(role)) return Response.json({ error: "Owner, Admin, or Designer access is required to add customers." }, { status: 403 });
    const payload = await request.json() as { customer?: unknown };
    const input = cleanCustomer(payload.customer);
    if (!input) return Response.json({ error: "Enter the customer's name." }, { status: 400 });
    const problem = customerProblem(input);
    if (problem) return Response.json({ error: problem }, { status: 400 });
    const existing = findCustomerByName(await workspaceCustomerNames(auth.db, workspaceId), input.name);
    if (existing) return Response.json({ error: `A customer named “${existing.name}” already exists.`, customerId: existing.id }, { status: 409 });
    const now = Date.now();
    const row = { id: crypto.randomUUID(), organizationId: workspaceId, ...input, archived: false, createdBy: auth.user.email, createdAt: now, updatedAt: now };
    await auth.db.insert(customers).values(row);
    return Response.json({ customer: publicCustomer({ id: row.id, organizationId: row.organizationId, ...input, archived: false, createdAt: now, updatedAt: now, jobCount: 0, lastJobAt: null }) }, { status: 201 });
  } catch (error) { return apiError(error); }
}
