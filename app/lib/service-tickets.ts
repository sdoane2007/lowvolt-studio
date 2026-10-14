// Service tickets: statuses, who may change what, charges, and the sign-off rule.
// Kept free of framework imports so it can be unit tested directly in Node.

export const TICKET_STATUSES = ["OPEN", "SCHEDULED", "IN_PROGRESS", "RETURN_TRIP", "COMPLETED"] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];
export const TICKET_STATUS_LABELS: Record<TicketStatus, string> = { OPEN: "Open", SCHEDULED: "Scheduled", IN_PROGRESS: "In progress", RETURN_TRIP: "Return trip needed", COMPLETED: "Completed" };

export const TICKET_PRIORITIES = ["LOW", "NORMAL", "HIGH", "EMERGENCY"] as const;
export type TicketPriority = (typeof TICKET_PRIORITIES)[number];
export const TICKET_PRIORITY_LABELS: Record<TicketPriority, string> = { LOW: "Low", NORMAL: "Normal", HIGH: "High", EMERGENCY: "Emergency" };

export const TICKET_BILLING = ["BILLABLE", "WARRANTY", "CONTRACT"] as const;
export type TicketBilling = (typeof TICKET_BILLING)[number];
export const TICKET_BILLING_LABELS: Record<TicketBilling, string> = { BILLABLE: "Billable", WARRANTY: "Warranty", CONTRACT: "Service contract" };

/** A part used on the call. Technicians add parts; only the office sets prices. */
export type TicketPart = { id: string; name: string; qty: number; unitPrice: number | null };
export type TimeEntry = { id: string; date: string; tech: string; hours: number };

export type ServiceTicket = {
  id: string; customerId: string; siteId: string | null; number: string; title: string; problem: string; deviceLabel: string;
  status: TicketStatus; priority: TicketPriority; billing: TicketBilling; scheduledDate: string | null; techEmails: string[];
  resolution: string; parts: TicketPart[]; time: TimeEntry[]; tripCharge: number | null; laborRate: number | null;
  returnReason: string; returnDate: string | null; returnTrips: number;
  createdBy: string; createdAt: number; updatedAt: number; completedAt: number | null; signedAt: number | null;
};

const pick = <T extends string>(list: readonly T[], value: unknown, fallback: T): T => list.includes(value as T) ? value as T : fallback;
export const cleanTicketStatus = (value: unknown) => pick(TICKET_STATUSES, value, "OPEN");
export const cleanPriority = (value: unknown) => pick(TICKET_PRIORITIES, value, "NORMAL");
export const cleanBilling = (value: unknown) => pick(TICKET_BILLING, value, "BILLABLE");

const line = (value: unknown, max: number) => typeof value === "string" ? value.trim().replace(/\s+/g, " ").slice(0, max) : "";
const block = (value: unknown, max: number) => typeof value === "string" ? value.replace(/\r\n?/g, "\n").trim().slice(0, max) : "";
const isoDate = (value: unknown) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) ? value : null;
const money = (value: unknown): number | null => {
  if (value === null || value === undefined || value === "") return null;
  const number = typeof value === "number" ? value : Number(String(value).replace(/[$,\s]/g, ""));
  return Number.isFinite(number) && number >= 0 && number <= 1_000_000 ? Math.round(number * 100) / 100 : null;
};
const round2 = (value: number) => Math.round(value * 100) / 100;
const newId = () => (globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`).slice(0, 36);

/** Parts from the client. Technicians cannot set prices: their parts keep the stored price for the same part id, and new parts start unpriced. */
export function cleanParts(value: unknown, options: { office: boolean; current: TicketPart[] }): TicketPart[] {
  if (!Array.isArray(value)) return options.current;
  const stored = new Map(options.current.map(part => [part.id, part]));
  return value.slice(0, 100).flatMap(item => {
    if (!item || typeof item !== "object") return [];
    const input = item as Record<string, unknown>;
    const name = line(input.name, 160);
    if (!name) return [];
    const id = typeof input.id === "string" && input.id.length <= 64 && input.id ? input.id : newId();
    const qty = typeof input.qty === "number" && Number.isFinite(input.qty) && input.qty > 0 ? Math.min(10_000, Math.round(input.qty * 100) / 100) : 1;
    const unitPrice = options.office ? money(input.unitPrice) : stored.get(id)?.unitPrice ?? null;
    return [{ id, name, qty, unitPrice }];
  });
}

export function cleanTime(value: unknown): TimeEntry[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 100).flatMap(item => {
    if (!item || typeof item !== "object") return [];
    const input = item as Record<string, unknown>;
    const hours = typeof input.hours === "number" && Number.isFinite(input.hours) && input.hours > 0 ? Math.min(24, Math.round(input.hours * 100) / 100) : 0;
    const date = isoDate(input.date);
    if (!hours || !date) return [];
    return [{ id: typeof input.id === "string" && input.id && input.id.length <= 64 ? input.id : newId(), date, tech: line(input.tech, 120), hours }];
  });
}

export type NewTicket = { customerId: string; siteId: string | null; title: string; problem: string; deviceLabel: string; priority: TicketPriority; billing: TicketBilling; scheduledDate: string | null; techEmails: string[] };

/** A new service call. Anyone who works calls (office or technician) can open one; only the office assigns the crew. */
export function cleanNewTicket(raw: unknown, options: { office: boolean; memberEmails: string[] }): NewTicket | { error: string } {
  const input = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
  const title = line(input.title, 120);
  if (!title) return { error: "Describe the problem in a few words." };
  const customerId = line(input.customerId, 64);
  if (!customerId) return { error: "Choose the customer." };
  const crew = options.office ? cleanCrew(input.techEmails, options.memberEmails) : [];
  if ("error" in crew) return crew;
  const date = input.scheduledDate ? isoDate(input.scheduledDate) : null;
  if (input.scheduledDate && !date) return { error: "Enter a valid date." };
  return {
    customerId, siteId: line(input.siteId, 64) || null, title, problem: block(input.problem, 5000), deviceLabel: line(input.deviceLabel, 80),
    priority: cleanPriority(input.priority), billing: options.office ? cleanBilling(input.billing) : "BILLABLE", scheduledDate: date, techEmails: crew,
  };
}

function cleanCrew(value: unknown, memberEmails: string[]): string[] | { error: string } {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) return { error: "Choose the technicians." };
  const allowed = new Set(memberEmails.map(email => email.toLowerCase()));
  const emails = [...new Set(value.filter((email): email is string => typeof email === "string").map(email => email.toLowerCase()))];
  const unknown = emails.find(email => !allowed.has(email));
  return unknown ? { error: `${unknown} is not in this workspace.` } : emails.slice(0, 20);
}

export type TicketPatch = Partial<Pick<ServiceTicket, "title" | "problem" | "deviceLabel" | "status" | "priority" | "billing" | "scheduledDate" | "techEmails" | "resolution" | "parts" | "time" | "tripCharge" | "siteId" | "returnReason" | "returnDate">>;

const OFFICE_ONLY = ["title", "priority", "billing", "scheduledDate", "techEmails", "tripCharge", "siteId"] as const;

/**
 * A change to a ticket. Technicians may update status, the problem, device, work notes, parts, time, and the return trip;
 * the office may also change the title, priority, billing, date, crew, trip charge, site, and prices. Signed tickets are records and cannot change.
 */
export function cleanTicketPatch(raw: unknown, options: { office: boolean; memberEmails: string[]; current: ServiceTicket }): TicketPatch | { error: string } {
  if (options.current.signedAt) return { error: "This ticket was signed by the customer and is locked." };
  if (!raw || typeof raw !== "object") return { error: "Nothing to save." };
  const input = raw as Record<string, unknown>;
  if (!options.office) { const blocked = OFFICE_ONLY.find(key => key in input); if (blocked) return { error: "Only the office can change the title, priority, billing, date, crew, site, or charges." }; }
  const patch: TicketPatch = {};
  if ("title" in input) { const title = line(input.title, 120); if (!title) return { error: "The ticket needs a title." }; patch.title = title; }
  if ("problem" in input) patch.problem = block(input.problem, 5000);
  if ("deviceLabel" in input) patch.deviceLabel = line(input.deviceLabel, 80);
  if ("status" in input) { if (!TICKET_STATUSES.includes(input.status as TicketStatus)) return { error: "Choose a valid status." }; patch.status = input.status as TicketStatus; }
  if ("priority" in input) patch.priority = cleanPriority(input.priority);
  if ("billing" in input) patch.billing = cleanBilling(input.billing);
  if ("scheduledDate" in input) { if (input.scheduledDate === null || input.scheduledDate === "") patch.scheduledDate = null; else { const date = isoDate(input.scheduledDate); if (!date) return { error: "Enter a valid date." }; patch.scheduledDate = date; } }
  if ("techEmails" in input) { const crew = cleanCrew(input.techEmails, options.memberEmails); if ("error" in crew) return crew; patch.techEmails = crew; }
  if ("resolution" in input) patch.resolution = block(input.resolution, 10_000);
  if ("parts" in input) patch.parts = cleanParts(input.parts, { office: options.office, current: options.current.parts });
  if ("time" in input) patch.time = cleanTime(input.time);
  if ("tripCharge" in input) patch.tripCharge = money(input.tripCharge);
  if ("siteId" in input) patch.siteId = line(input.siteId, 64) || null;
  if ("returnReason" in input) patch.returnReason = block(input.returnReason, 2000);
  if ("returnDate" in input) { if (input.returnDate === null || input.returnDate === "") patch.returnDate = null; else { const date = isoDate(input.returnDate); if (!date) return { error: "Enter a valid return date." }; patch.returnDate = date; } }
  const next = { ...options.current, ...patch };
  if (next.status === "RETURN_TRIP" && !next.returnReason.trim()) return { error: "Say why a return trip is needed." };
  return patch;
}

/** Marking a ticket scheduled with no date yet is fine; giving an open ticket a date schedules it. */
export function statusAfter(current: ServiceTicket, patch: TicketPatch): TicketStatus {
  if (patch.status) return patch.status;
  if (current.status === "OPEN" && patch.scheduledDate) return "SCHEDULED";
  return current.status;
}

/** Sign-off opens only on a completed ticket with notes on what was done, and only once. */
export function canSign(ticket: Pick<ServiceTicket, "status" | "resolution" | "signedAt">) {
  return ticket.status === "COMPLETED" && ticket.resolution.trim().length > 0 && !ticket.signedAt;
}

export function signBlocker(ticket: Pick<ServiceTicket, "status" | "resolution" | "signedAt">) {
  if (ticket.signedAt) return "The customer has already signed this ticket.";
  if (ticket.status !== "COMPLETED") return "Mark the ticket Completed before the customer signs.";
  if (!ticket.resolution.trim()) return "Fill in what was done before the customer signs.";
  return null;
}

/** Charges for the call. Unpriced parts count as zero and are reported so the office can price them. Non-billable calls bill nothing. */
export function ticketTotals(ticket: Pick<ServiceTicket, "parts" | "time" | "tripCharge" | "laborRate" | "billing">) {
  const parts = round2(ticket.parts.reduce((sum, part) => sum + (part.unitPrice ?? 0) * part.qty, 0));
  const hours = round2(ticket.time.reduce((sum, entry) => sum + entry.hours, 0));
  const labor = round2(hours * (ticket.laborRate ?? 0));
  const trip = ticket.tripCharge ?? 0;
  const total = round2(parts + labor + trip);
  return { parts, hours, labor, trip, total, billed: ticket.billing === "BILLABLE" ? total : 0, unpriced: ticket.parts.filter(part => part.unitPrice == null).length };
}

/** Removes prices for roles that cannot see pricing. */
export function withoutPrices(ticket: ServiceTicket): ServiceTicket {
  return { ...ticket, parts: ticket.parts.map(part => ({ ...part, unitPrice: null })), tripCharge: null, laborRate: null };
}

/** Checks a signature image from the pad: a PNG data URL under 400 KB. Returns the bytes or null. */
export function decodeSignature(dataUrl: unknown): Uint8Array | null {
  if (typeof dataUrl !== "string" || !dataUrl.startsWith("data:image/png;base64,") || dataUrl.length > 560_000) return null;
  try {
    const binary = atob(dataUrl.slice("data:image/png;base64,".length));
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    // PNG files start with these eight bytes.
    const signature = [137, 80, 78, 71, 13, 10, 26, 10];
    return bytes.length > 100 && signature.every((byte, index) => bytes[index] === byte) ? bytes : null;
  } catch { return null; }
}
