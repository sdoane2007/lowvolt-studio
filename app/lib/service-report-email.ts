// The service report as an email: what was wrong, what was done, parts, hours, charges (pricing roles only), and sign-off.
// Kept free of framework imports so it can be unit tested directly in Node.
import { emailLayout } from "./email";
import { TICKET_BILLING_LABELS, TICKET_STATUS_LABELS, type ServiceTicket } from "./service-tickets";

const money = (value: number) => value.toLocaleString("en-US", { style: "currency", currency: "USD" });
const day = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

export function serviceReportEmail(input: {
  company: string; accent: string; ticket: ServiceTicket; customerName: string; contactName: string; site: string;
  hours: number; note?: string; signature: { signerName: string; signedAt: number } | null;
  /** Charges, only when the sender may see pricing and the call is billable. */
  totals: { parts: number; labor: number; trip: number; total: number } | null;
}) {
  const { ticket } = input;
  const sections = [
    input.note?.trim() || `${input.contactName ? `Hi ${input.contactName.split(",")[0].trim()},` : "Hello,"}\n\nHere is the service report for ${ticket.title}${input.site ? ` at ${input.site}` : ""}.`,
    ticket.problem && `Reported problem\n${ticket.problem}`,
    `Work performed\n${ticket.resolution || "Not filled in yet."}`,
    ticket.status === "RETURN_TRIP" && ticket.returnReason && `Return trip needed\n${ticket.returnReason}${ticket.returnDate ? ` (planned ${day(ticket.returnDate)})` : ""}`,
    ticket.parts.length > 0 && `Parts used\n${ticket.parts.map((part) => `${part.qty} × ${part.name}`).join("\n")}`,
    input.signature ? `Signed by ${input.signature.signerName} on ${new Date(input.signature.signedAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}.` : "Not signed yet.",
  ].filter((item): item is string => Boolean(item));
  const details: [string, string][] = [
    ["Ticket", ticket.number], ["Customer", input.customerName], ...(input.site ? [["Site", input.site] as [string, string]] : []),
    ["Visit", ticket.scheduledDate ? day(ticket.scheduledDate) : "—"], ["Status", TICKET_STATUS_LABELS[ticket.status]],
    ...(ticket.deviceLabel ? [["Device", ticket.deviceLabel] as [string, string]] : []),
    ...(input.hours > 0 ? [["Labor hours", String(input.hours)] as [string, string]] : []),
    ...(ticket.billing !== "BILLABLE" ? [["Billing", `${TICKET_BILLING_LABELS[ticket.billing]}, no charge`] as [string, string]]
      : input.totals ? [
        ["Parts", money(input.totals.parts)], ["Labor", money(input.totals.labor)],
        ...(input.totals.trip > 0 ? [["Trip charge", money(input.totals.trip)] as [string, string]] : []), ["Total", money(input.totals.total)],
      ] as [string, string][] : []),
  ];
  const subject = `Service report ${ticket.number} from ${input.company}: ${ticket.title}`;
  return { subject, ...emailLayout({ company: input.company, accent: input.accent, heading: `Service report ${ticket.number}`, message: sections.join("\n\n"), details }) };
}
