import { customerSites, customers, organizations, serviceTickets } from "@/db/schema";
import { eq } from "drizzle-orm";
import { apiError, getWorkspaceRole, requireApiUser } from "@/app/lib/api";
import { canEdit, canUpdateDeviceStatus, canViewPricing } from "@/app/lib/access";
import { cleanNewTicket } from "@/app/lib/service-tickets";
import { findWorkspaceCustomer, resolveJobSite, workspaceCustomerNames } from "@/app/lib/customers-server";
import { cleanCustomer, customerProblem, findCustomerByName } from "@/app/lib/customers";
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

/**
 * Opens a service call with the next S-number, for an existing customer (`customerId`) or a new one (`newCustomer`),
 * at an existing site (`siteId`) or a new one (`siteName` / `siteAddress`). Office and technicians can open calls; only the office assigns the crew.
 */
export async function POST(request: Request, context: RouteContext) {
  try {
    const auth = await requireApiUser();
    if (!auth) return Response.json({ error: "Sign in is required." }, { status: 401 });
    const { workspaceId } = await context.params;
    const role = await getWorkspaceRole(auth.db, workspaceId, auth.user.email);
    if (!role || !canUpdateDeviceStatus(role)) return Response.json({ error: "Technician access or higher is required to open service calls." }, { status: 403 });
    const payload = await request.json() as Record<string, unknown>;
    const now = Date.now();

    // Resolve the customer first, so a bad customer never leaves half a ticket behind.
    let customer: { id: string; name: string } | null = null;
    let newCustomerRow: (typeof customers.$inferInsert) | null = null;
    if (payload.newCustomer && typeof payload.newCustomer === "object") {
      const input = cleanCustomer(payload.newCustomer);
      if (!input) return Response.json({ error: "Enter the new customer's name." }, { status: 400 });
      const problem = customerProblem(input);
      if (problem) return Response.json({ error: problem }, { status: 400 });
      // Typing an existing customer's name files the call under that customer instead of creating a duplicate.
      const existing = findCustomerByName(await workspaceCustomerNames(auth.db, workspaceId), input.name);
      if (existing) customer = { id: existing.id, name: existing.name };
      else {
        newCustomerRow = { id: crypto.randomUUID(), organizationId: workspaceId, ...input, archived: false, createdBy: auth.user.email, createdAt: now, updatedAt: now };
        customer = { id: newCustomerRow.id, name: input.name };
      }
    } else {
      const found = typeof payload.customerId === "string" ? await findWorkspaceCustomer(auth.db, workspaceId, payload.customerId) : null;
      if (!found || found.archived) return Response.json({ error: "Choose a customer, or add a new one." }, { status: 400 });
      customer = { id: found.id, name: found.name };
    }

    const crew = await workspaceCrew(auth.db, workspaceId);
    const input = cleanNewTicket({ ...payload, customerId: customer.id }, { office: canEdit(role), memberEmails: crew.map(member => member.email) });
    if ("error" in input) return Response.json({ error: input.error }, { status: 400 });
    // The chosen site, a match by name and address, or a new site for this customer.
    const site = input.siteId || typeof payload.siteName === "string" || typeof payload.siteAddress === "string"
      ? await resolveJobSite(auth.db, { workspaceId, customerId: customer.id, siteId: input.siteId || undefined, siteName: typeof payload.siteName === "string" ? payload.siteName : "", address: typeof payload.siteAddress === "string" ? payload.siteAddress : "", createdBy: auth.user.email, now })
      : null;

    const [workspace] = await auth.db.select({ laborRate: organizations.laborRate }).from(organizations).where(eq(organizations.id, workspaceId)).limit(1);
    const id = crypto.randomUUID();
    const number = await nextDocumentNumber(auth.db, workspaceId, "S");
    const statements = [
      ...(newCustomerRow ? [auth.db.insert(customers).values(newCustomerRow)] : []),
      ...(site?.newSite ? [auth.db.insert(customerSites).values(site.newSite)] : []),
      auth.db.insert(serviceTickets).values({
        id, organizationId: workspaceId, customerId: customer.id, siteId: site?.siteId ?? null, number, title: input.title, problem: input.problem, deviceLabel: input.deviceLabel,
        status: input.scheduledDate ? "SCHEDULED" : "OPEN", priority: input.priority, billing: input.billing, scheduledDate: input.scheduledDate,
        techEmailsJson: JSON.stringify(input.techEmails), laborRate: workspace?.laborRate ?? null, createdBy: auth.user.email, createdAt: now, updatedAt: now,
      }),
    ];
    // One batch: the new customer, site, and ticket are saved together or not at all.
    await auth.db.batch(statements as [typeof statements[number], ...typeof statements]);
    return Response.json({ ticket: { id, number }, customer }, { status: 201 });
  } catch (error) { return apiError(error); }
}
