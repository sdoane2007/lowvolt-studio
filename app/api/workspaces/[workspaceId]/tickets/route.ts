import { organizations, serviceTickets } from "@/db/schema";
import { eq } from "drizzle-orm";
import { apiError, getWorkspaceRole, requireApiUser } from "@/app/lib/api";
import { canEdit, canUpdateDeviceStatus, canViewPricing } from "@/app/lib/access";
import { cleanNewTicket } from "@/app/lib/service-tickets";
import { findCustomerSite, findWorkspaceCustomer } from "@/app/lib/customers-server";
import { listTickets, workspaceCrew } from "@/app/lib/ticket-server";
import { nextDocumentNumber } from "@/app/lib/proposal-server";

type RouteContext = { params: Promise<{ workspaceId: string }> };

export const dynamic = "force-dynamic";

/** Service tickets in the workspace, newest first; `?customerId=` limits them to one customer. Everyone in the workspace can view. */
export async function GET(request: Request, context: RouteContext) {
  try {
    const auth = await requireApiUser();
    if (!auth) return Response.json({ error: "Sign in is required." }, { status: 401 });
    const { workspaceId } = await context.params;
    const role = await getWorkspaceRole(auth.db, workspaceId, auth.user.email);
    if (!role) return Response.json({ error: "Workspace not found." }, { status: 404 });
    const customerId = new URL(request.url).searchParams.get("customerId") || undefined;
    return Response.json({
      role, canCreate: canUpdateDeviceStatus(role), canManage: canEdit(role), priced: canViewPricing(role),
      tickets: await listTickets(auth.db, workspaceId, { customerId, priced: canViewPricing(role) }),
      crew: await workspaceCrew(auth.db, workspaceId),
    });
  } catch (error) { return apiError(error); }
}

/** Opens a service call with the next S-number. Office and technicians can open calls; only the office assigns the crew. */
export async function POST(request: Request, context: RouteContext) {
  try {
    const auth = await requireApiUser();
    if (!auth) return Response.json({ error: "Sign in is required." }, { status: 401 });
    const { workspaceId } = await context.params;
    const role = await getWorkspaceRole(auth.db, workspaceId, auth.user.email);
    if (!role || !canUpdateDeviceStatus(role)) return Response.json({ error: "Technician access or higher is required to open service calls." }, { status: 403 });
    const crew = await workspaceCrew(auth.db, workspaceId);
    const input = cleanNewTicket(await request.json(), { office: canEdit(role), memberEmails: crew.map(member => member.email) });
    if ("error" in input) return Response.json({ error: input.error }, { status: 400 });
    const customer = await findWorkspaceCustomer(auth.db, workspaceId, input.customerId);
    if (!customer || customer.archived) return Response.json({ error: "That customer was not found or has been archived." }, { status: 400 });
    if (input.siteId) {
      const site = await findCustomerSite(auth.db, workspaceId, customer.id, input.siteId);
      if (!site || site.archived) return Response.json({ error: "That site was not found or has been archived." }, { status: 400 });
    }
    const [workspace] = await auth.db.select({ laborRate: organizations.laborRate }).from(organizations).where(eq(organizations.id, workspaceId)).limit(1);
    const now = Date.now();
    const id = crypto.randomUUID();
    const number = await nextDocumentNumber(auth.db, workspaceId, "S");
    await auth.db.insert(serviceTickets).values({
      id, organizationId: workspaceId, customerId: customer.id, siteId: input.siteId, number, title: input.title, problem: input.problem, deviceLabel: input.deviceLabel,
      status: input.scheduledDate ? "SCHEDULED" : "OPEN", priority: input.priority, billing: input.billing, scheduledDate: input.scheduledDate,
      techEmailsJson: JSON.stringify(input.techEmails), laborRate: workspace?.laborRate ?? null, createdBy: auth.user.email, createdAt: now, updatedAt: now,
    });
    return Response.json({ ticket: { id, number } }, { status: 201 });
  } catch (error) { return apiError(error); }
}
