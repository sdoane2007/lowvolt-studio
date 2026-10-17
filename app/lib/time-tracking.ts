// Technician time: validation, rounding, budgets, timesheet totals, and the spreadsheet export.
// Kept free of framework imports so it can be unit tested directly in Node.

export type JobType = "INSTALL" | "SERVICE";

export const PAY_TYPES = ["REGULAR", "OVERTIME", "DOUBLE"] as const;
export type PayType = (typeof PAY_TYPES)[number];
export const PAY_TYPE_LABELS: Record<PayType, string> = { REGULAR: "Regular", OVERTIME: "Overtime", DOUBLE: "Double time" };
/** Short labels for tight spaces and the QuickBooks export. */
export const PAY_TYPE_SHORT: Record<PayType, string> = { REGULAR: "Reg", OVERTIME: "OT", DOUBLE: "DT" };
export const cleanPayType = (value: unknown): PayType => PAY_TYPES.includes(value as PayType) ? value as PayType : "REGULAR";
export type EntryStatus = "PENDING" | "APPROVED";

/** A time entry as the API returns it, with labels for the job and person. */
export type TimeEntry = {
  id: string; userEmail: string; userName: string; jobType: JobType; projectId: string | null; ticketId: string | null;
  jobLabel: string; jobNumber: string; customerName: string; startedAt: number; endedAt: number | null; minutes: number;
  note: string; billable: boolean; payType: PayType; status: EntryStatus; approvedBy: string | null; approvedAt: number | null;
};

const MAX_MINUTES = 16 * 60;
/** A forgotten timer is capped here when stopped, so one missed Stop cannot add days of hours. */
export const MAX_ENTRY_HOURS = MAX_MINUTES / 60;

/** Whole minutes between two times, at least 1 and at most 16 hours. */
export function minutesBetween(startedAt: number, endedAt: number) {
  return Math.min(MAX_MINUTES, Math.max(1, Math.round((endedAt - startedAt) / 60_000)));
}

/** Minutes so far, for a running timer, or the stored minutes for a stopped one. */
export function entryMinutes(entry: Pick<TimeEntry, "startedAt" | "endedAt" | "minutes">, now = Date.now()) {
  return entry.endedAt == null ? Math.max(0, Math.round((now - entry.startedAt) / 60_000)) : entry.minutes;
}

export const hoursOf = (minutes: number) => Math.round(minutes / 60 * 100) / 100;

/** "1:05" style clock text for a running timer (hours:minutes), or seconds when asked. */
export function clockText(milliseconds: number, withSeconds = false) {
  const total = Math.max(0, Math.floor(milliseconds / 1000));
  const hours = Math.floor(total / 3600), minutes = Math.floor((total % 3600) / 60), seconds = total % 60;
  return withSeconds ? `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}` : `${hours}:${String(minutes).padStart(2, "0")}`;
}

export type EntryEdit = { startedAt?: number; endedAt?: number; note?: string; billable?: boolean };

/**
 * Checks a new or edited entry. Times must be in order, no longer than 16 hours, and not in the future
 * (a few minutes of clock difference between phones is allowed).
 */
export function cleanEntryTimes(input: { startedAt: unknown; endedAt: unknown }, now = Date.now()): { startedAt: number; endedAt: number; minutes: number } | { error: string } {
  const startedAt = typeof input.startedAt === "number" ? input.startedAt : Number.NaN;
  const endedAt = typeof input.endedAt === "number" ? input.endedAt : Number.NaN;
  if (!Number.isFinite(startedAt) || !Number.isFinite(endedAt)) return { error: "Enter a start and end time." };
  if (endedAt <= startedAt) return { error: "The end time must be after the start time." };
  if (endedAt > now + 5 * 60_000) return { error: "Time cannot end in the future." };
  if (endedAt - startedAt > MAX_MINUTES * 60_000) return { error: `One entry can be at most ${MAX_ENTRY_HOURS} hours. Split longer days into two entries.` };
  if (startedAt < now - 400 * 86_400_000) return { error: "That date is too far back." };
  return { startedAt, endedAt, minutes: minutesBetween(startedAt, endedAt) };
}

export function cleanNote(value: unknown) {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, 300) : "";
}

/** Monday 00:00 to the next Monday 00:00 in local time, for the week containing `date`. */
export function weekRange(date: Date) {
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  const end = new Date(start); end.setDate(end.getDate() + 7);
  return { start: start.getTime(), end: end.getTime() };
}

/** Hours used against the budget for a job: on track, close (90%+), or over. */
export function budgetStatus(usedMinutes: number, budgetHours: number | null) {
  const used = hoursOf(usedMinutes);
  if (!budgetHours || budgetHours <= 0) return { used, budget: null, percent: null, remaining: null, state: "none" as const };
  const percent = Math.round(used / budgetHours * 100);
  return { used, budget: Math.round(budgetHours * 100) / 100, percent, remaining: Math.round((budgetHours - used) * 100) / 100, state: percent > 100 ? "over" as const : percent >= 90 ? "close" as const : "ok" as const };
}

/** Totals by person for a timesheet week: hours, approved and billable hours, and hours by pay type. */
export function timesheetTotals(entries: Pick<TimeEntry, "userEmail" | "userName" | "startedAt" | "endedAt" | "minutes" | "status" | "billable" | "payType">[], now = Date.now()) {
  const people = new Map<string, { userEmail: string; userName: string; minutes: number; approvedMinutes: number; billableMinutes: number; byPayType: Record<PayType, number>; entries: number; running: boolean }>();
  for (const entry of entries) {
    const person = people.get(entry.userEmail) || { userEmail: entry.userEmail, userName: entry.userName, minutes: 0, approvedMinutes: 0, billableMinutes: 0, byPayType: { REGULAR: 0, OVERTIME: 0, DOUBLE: 0 }, entries: 0, running: false };
    const minutes = entryMinutes(entry, now);
    person.minutes += minutes; person.entries += 1;
    person.byPayType[cleanPayType(entry.payType)] += minutes;
    if (entry.status === "APPROVED") person.approvedMinutes += minutes;
    if (entry.billable) person.billableMinutes += minutes;
    if (entry.endedAt == null) person.running = true;
    people.set(entry.userEmail, person);
  }
  return [...people.values()].sort((a, b) => a.userName.localeCompare(b.userName));
}

const csvCell = (value: string | number) => {
  const text = String(value);
  const safe = /^[=+\-@]/.test(text) ? `'${text}` : text;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};
const localDate = (time: number) => { const date = new Date(time); return `${String(date.getMonth() + 1).padStart(2, "0")}/${String(date.getDate()).padStart(2, "0")}/${date.getFullYear()}`; };
const localTime = (time: number) => new Date(time).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });

/**
 * Timesheet rows in the layout QuickBooks time imports expect: one row per entry with date, employee, customer,
 * job, hours (decimal), billable, and notes. Running timers are left out.
 */
export function timesheetCsv(entries: TimeEntry[]) {
  const header = ["Date", "Employee", "Employee email", "Customer", "Job", "Job type", "Start", "End", "Hours", "Pay type", "Billable", "Status", "Notes"];
  const rows = entries.filter(entry => entry.endedAt != null).sort((a, b) => a.startedAt - b.startedAt).map(entry => [
    localDate(entry.startedAt), entry.userName, entry.userEmail, entry.customerName, [entry.jobNumber, entry.jobLabel].filter(Boolean).join(" "),
    entry.jobType === "SERVICE" ? "Service" : "Install", localTime(entry.startedAt), localTime(entry.endedAt!), hoursOf(entry.minutes).toFixed(2),
    PAY_TYPE_LABELS[cleanPayType(entry.payType)], entry.billable ? "Yes" : "No", entry.status === "APPROVED" ? "Approved" : "Pending", entry.note,
  ]);
  return [header, ...rows].map(row => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
}
