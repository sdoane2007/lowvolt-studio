import { eq } from "drizzle-orm";
import { customerSites, customers, ticketSignatures, timeEntries } from "@/db/schema";
import { getWorkspaceRole, requireApiUser } from "@/app/lib/api";
import { canUpdateDeviceStatus, canViewPricing } from "@/app/lib/access";
import { siteLabel } from "@/app/lib/customer-sites";
import { EmailNotConfiguredError, emailConfigured, parseRecipients, sendEmail } from "@/app/lib/email";
import { emailApiError, emailHistory, logEmail, workspaceBranding } from "@/app/lib/email-server";
import { serviceReportEmail } from "@/app/lib/service-report-email";
import { ticketTotals } from "@/app/lib/service-tickets";
import { findTicket } from "@/app/lib/ticket-server";
import { entriesWhere } from "@/app/lib/time-server";
import { hoursOf } from "@/app/lib/time-tracking";

type RouteContext = { params: Promise<{ workspaceId: string; ticketId: string }> };

export const dynamic = "force-dynamic";

async function access(context: RouteContext) {
  const auth = await requireApiUser();
  if (!auth) return { response: Response.json({ error: "Sign in is required." }, { status: 401 }) };
  const { workspaceId, ticketId } = await context.params;
  const role = await getWorkspaceRole(auth.db, workspaceId, auth.user.email);
  if (!role || !canUpdateDeviceStatus(role)) return { response: Response.json({ error: "Technician access or higher is required to email service reports." }, { status: 403 }) };
  const ticket = await findTicket(auth.db, workspaceId, ticketId);
  if (!ticket) return { response: Response.json({ error: "Service ticket not found." }, { status: 404 }) };
  return { auth, role, ticket, workspaceId, ticketId };
}

/** Emails sent for this ticket. */
export async function GET(_request: Request, context: RouteContext) {
  try {
    const found = await access(context);
    if (!found.auth) return found.response;
    return Response.json({ configured: emailConfigured(), history: await emailHistory(found.auth.db, { ticketId: found.ticketId }) });
  } catch (error) { return emailApiError(error); }
}

/** Emails the service report to the customer: `{ to, message, requestId }`. Charges are included only for pricing roles. */
export async function POST(request: Request, context: RouteContext) {
  try {
    const found = await access(context);
    if (!found.auth) return found.response;
    const { auth, role, ticket, workspaceId, ticketId } = found;
    if (!emailConfigured()) throw new EmailNotConfiguredError();
    const payload = await request.json() as { to?: unknown; message?: unknown; requestId?: unknown };
    const to = parseRecipients(payload.to, 5);
    if (!to) return Response.json({ error: "Enter up to 5 valid email addresses, separated by commas." }, { status: 400 });
    const requestId = typeof payload.requestId === "string" && /^[\w-]{8,80}$/.test(payload.requestId) ? payload.requestId : crypto.randomUUID();
    const note = typeof payload.message === "string" ? payload.message.trim().slice(0, 2000) : "";

    const [customer] = await auth.db.select({ name: customers.name, contactName: customers.contactName }).from(customers).where(eq(customers.id, ticket.customerId)).limit(1);
    const [site] = ticket.siteId ? await auth.db.select({ name: customerSites.name, address: customerSites.address }).from(customerSites).where(eq(customerSites.id, ticket.siteId)).limit(1) : [];
    const [signature] = await auth.db.select({ signerName: ticketSignatures.signerName, signedAt: ticketSignatures.signedAt }).from(ticketSignatures).where(eq(ticketSignatures.ticketId, ticketId)).limit(1);
    const tracked = (await entriesWhere(auth.db, eq(timeEntries.ticketId, ticketId))).map((entry) => ({ id: entry.id, date: "", tech: entry.userName, hours: hoursOf(entry.minutes) }));
    const withTracked = { ...ticket, time: [...ticket.time, ...tracked] };
    const totals = ticketTotals(withTracked);
    const { settings } = await workspaceBranding(auth.db, workspaceId);
    const company = settings.companyName || "Your contractor";
    const { subject, html, text } = serviceReportEmail({
      company, accent: settings.accentColor, ticket, customerName: customer?.name || "", contactName: customer?.contactName || "", site: site ? siteLabel(site) : "",
      hours: totals.hours, note, signature: signature || null, totals: canViewPricing(role) && ticket.billing === "BILLABLE" ? totals : null,
    });
    const resendId = await sendEmail({
      to, subject, html, text, fromName: company, replyTo: settings.email || auth.user.email,
      idempotencyKey: `ticket-email/${ticketId}/${requestId}`, tags: [{ name: "kind", value: "service_report" }],
    });
    await logEmail(auth.db, { organizationId: workspaceId, kind: "SERVICE_REPORT", ticketId, recipients: to, subject, resendId, sentBy: auth.user.email });
    return Response.json({ ok: true, history: await emailHistory(auth.db, { ticketId }) });
  } catch (error) { return emailApiError(error); }
}
