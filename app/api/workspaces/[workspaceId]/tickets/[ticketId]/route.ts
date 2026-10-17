import { and, eq, isNull } from "drizzle-orm";
import { customerSites, customers, organizations, proposalSettings, serviceTickets, ticketSignatures } from "@/db/schema";
import { apiError, getWorkspaceRole, requireApiUser } from "@/app/lib/api";
import { canEdit, canUpdateDeviceStatus, canViewPricing } from "@/app/lib/access";
import { cleanSettings, parseStoredJson } from "@/app/lib/proposal";
import { canSign, cleanTicketPatch, statusAfter, ticketTotals, withoutPrices } from "@/app/lib/service-tickets";
import { findCustomerSite } from "@/app/lib/customers-server";
import { findTicket, workspaceCrew } from "@/app/lib/ticket-server";
import { entriesWhere } from "@/app/lib/time-server";
import { hoursOf } from "@/app/lib/time-tracking";
import { timeEntries } from "@/db/schema";

type RouteContext = { params: Promise<{ workspaceId: string; ticketId: string }> };

export const dynamic = "force-dynamic";

/** One ticket with its customer, site, sign-off, crew, and letterhead for the service report. Prices only for pricing roles. */
export async function GET(_request: Request, context: RouteContext) {
  try {
    const auth = await requireApiUser();
    if (!auth) return Response.json({ error: "Sign in is required." }, { status: 401 });
    const { workspaceId, ticketId } = await context.params;
    const role = await getWorkspaceRole(auth.db, workspaceId, auth.user.email);
    if (!role) return Response.json({ error: "Workspace not found." }, { status: 404 });
    const ticket = await findTicket(auth.db, workspaceId, ticketId);
    if (!ticket) return Response.json({ error: "Service ticket not found." }, { status: 404 });
    const priced = canViewPricing(role);
    // Hours techs logged on this call count as labor alongside any hours typed on the ticket itself.
    const tracked = (await entriesWhere(auth.db, eq(timeEntries.ticketId, ticketId))).map((entry) => ({ id: entry.id, date: new Date(entry.startedAt).toISOString().slice(0, 10), tech: entry.userName, hours: hoursOf(entry.minutes) }));
    const withTracked = { ...ticket, time: [...ticket.time, ...tracked] };
    const [customer] = await auth.db.select({ id: customers.id, name: customers.name, contactName: customers.contactName, phone: customers.phone, email: customers.email, address: customers.address }).from(customers).where(eq(customers.id, ticket.customerId)).limit(1);
    const sites = await auth.db.select({ id: customerSites.id, name: customerSites.name, address: customerSites.address, contactName: customerSites.contactName, phone: customerSites.phone, notes: customerSites.notes, archived: customerSites.archived }).from(customerSites).where(eq(customerSites.customerId, ticket.customerId));
    const [signature] = await auth.db.select({ signerName: ticketSignatures.signerName, signedAt: ticketSignatures.signedAt, capturedBy: ticketSignatures.capturedBy }).from(ticketSignatures).where(eq(ticketSignatures.ticketId, ticketId)).limit(1);
    const [organization] = await auth.db.select({ name: organizations.name, logoStorageKey: organizations.logoStorageKey, updatedAt: organizations.updatedAt }).from(organizations).where(eq(organizations.id, workspaceId)).limit(1);
    const [settingsRow] = await auth.db.select({ settingsJson: proposalSettings.settingsJson }).from(proposalSettings).where(eq(proposalSettings.organizationId, workspaceId)).limit(1);
    return Response.json({
      role, canUpdate: canUpdateDeviceStatus(role), canManage: canEdit(role), priced,
      ticket: priced ? ticket : withoutPrices(ticket), totals: priced ? ticketTotals(withTracked) : null, trackedTime: tracked, canSign: canSign(ticket) && canUpdateDeviceStatus(role),
      customer, site: sites.find(site => site.id === ticket.siteId) || null, sites: sites.filter(site => !site.archived || site.id === ticket.siteId).map(site => ({ ...site, archived: Boolean(site.archived) })),
      signature: signature ? { ...signature, imageUrl: `/api/workspaces/${workspaceId}/tickets/${ticketId}/signature?v=${signature.signedAt}` } : null,
      crew: await workspaceCrew(auth.db, workspaceId),
      letterhead: { ...cleanSettings(parseStoredJson(settingsRow?.settingsJson), organization?.name || ""), logoUrl: organization?.logoStorageKey ? `/api/workspaces/${workspaceId}/logo?v=${organization.updatedAt}` : null },
    });
  } catch (error) { return apiError(error); }
}

/** Updates a ticket (`{ changes }`), or schedules the return visit (`{ action: "scheduleReturn" }`). Signed tickets cannot change. */
export async function PATCH(request: Request, context: RouteContext) {
  try {
    const auth = await requireApiUser();
    if (!auth) return Response.json({ error: "Sign in is required." }, { status: 401 });
    const { workspaceId, ticketId } = await context.params;
    const role = await getWorkspaceRole(auth.db, workspaceId, auth.user.email);
    if (!role || !canUpdateDeviceStatus(role)) return Response.json({ error: "Technician access or higher is required to update service calls." }, { status: 403 });
    const current = await findTicket(auth.db, workspaceId, ticketId);
    if (!current) return Response.json({ error: "Service ticket not found." }, { status: 404 });
    if (current.signedAt) return Response.json({ error: "This ticket was signed by the customer and is locked." }, { status: 409 });
    const payload = await request.json() as { action?: unknown; changes?: unknown };
    const now = Date.now();
    const unchanged = and(eq(serviceTickets.id, ticketId), eq(serviceTickets.updatedAt, current.updatedAt), isNull(serviceTickets.signedAt));
    let changes: Partial<typeof serviceTickets.$inferInsert>;

    if (payload.action === "scheduleReturn") {
      if (current.status !== "RETURN_TRIP") return Response.json({ error: "Only a ticket waiting on a return trip can be rescheduled." }, { status: 409 });
      if (!current.returnDate) return Response.json({ error: "Set the return date first." }, { status: 400 });
      changes = { status: "SCHEDULED", scheduledDate: current.returnDate, returnTrips: current.returnTrips + 1, completedAt: null, updatedAt: now };
    } else {
      const office = canEdit(role);
      const patch = cleanTicketPatch(payload.changes, { office, memberEmails: (await workspaceCrew(auth.db, workspaceId)).map(member => member.email), current });
      if ("error" in patch) return Response.json({ error: patch.error }, { status: 400 });
      if (patch.siteId) {
        const site = await findCustomerSite(auth.db, workspaceId, current.customerId, patch.siteId);
        if (!site || site.archived) return Response.json({ error: "That site was not found or has been archived." }, { status: 400 });
      }
      const status = statusAfter(current, patch);
      const { techEmails, parts, time, ...rest } = patch;
      changes = { ...rest, status, updatedAt: now };
      if (techEmails) changes.techEmailsJson = JSON.stringify(techEmails);
      if (parts) changes.partsJson = JSON.stringify(parts);
      if (time) changes.timeJson = JSON.stringify(time);
      if (status === "COMPLETED" && current.status !== "COMPLETED") changes.completedAt = now;
      if (status !== "COMPLETED") changes.completedAt = null;
    }
    const saved = await auth.db.update(serviceTickets).set(changes).where(unchanged).returning({ id: serviceTickets.id });
    if (!saved.length) return Response.json({ error: "Someone else just updated this ticket. Reload and try again." }, { status: 409 });
    return Response.json({ ok: true });
  } catch (error) { return apiError(error); }
}
