// Install jobs: status, scheduling, the device schedule, and the pick list.
// Kept free of framework imports so it can be unit tested directly in Node.
import { deviceQuantity } from "./device-quantity";
import { DEVICE_INSTALL_STATUSES, isDeviceInstallStatus, type DeviceInstallStatus } from "./device-status";

export const INSTALL_STATUSES = ["NOT_SCHEDULED", "SCHEDULED", "IN_PROGRESS", "ON_HOLD", "COMPLETE"] as const;
export type InstallStatus = (typeof INSTALL_STATUSES)[number];
export const INSTALL_STATUS_LABELS: Record<InstallStatus, string> = {
  NOT_SCHEDULED: "Not scheduled", SCHEDULED: "Scheduled", IN_PROGRESS: "In progress", ON_HOLD: "On hold", COMPLETE: "Complete",
};

export function cleanInstallStatus(value: unknown): InstallStatus {
  return INSTALL_STATUSES.includes(value as InstallStatus) ? value as InstallStatus : "NOT_SCHEDULED";
}

/** An install job as the API returns it. */
export type InstallJob = {
  id: string; projectId: string; number: string; status: InstallStatus; scheduledDate: string | null; techEmails: string[];
  picked: Record<string, boolean>; notes: string; proposalRevision: number | null; createdAt: number; updatedAt: number; completedAt: number | null;
};
/** The short form shown on dashboards and lists. */
export type InstallSummary = Pick<InstallJob, "number" | "status" | "scheduledDate" | "techEmails" | "completedAt">;

const isoDate = (value: unknown) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) ? value : null;

export function parseJson<T>(value: string | null | undefined, fallback: T): T {
  if (!value) return fallback;
  try { return JSON.parse(value) as T; } catch { return fallback; }
}

/** Keeps only true flags on known-looking keys, capped so a bad client cannot grow the row without limit. */
export function cleanPicked(value: unknown): Record<string, boolean> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const result: Record<string, boolean> = {};
  for (const [key, flag] of Object.entries(value as Record<string, unknown>).slice(0, 2000)) if (flag === true && key.length <= 600) result[key] = true;
  return result;
}

/** Pick list changes as { key: true | false }. Sent as changes, not the whole list, so two techs ticking boxes at once do not undo each other. */
export function cleanPickedChanges(value: unknown): Record<string, boolean> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const result: Record<string, boolean> = {};
  for (const [key, flag] of Object.entries(value as Record<string, unknown>).slice(0, 500)) if (typeof flag === "boolean" && key.length <= 600) result[key] = flag;
  return result;
}

/** Applies pick list changes to the stored list. */
export function applyPicked(current: Record<string, boolean>, changes: Record<string, boolean>) {
  const next = { ...cleanPicked(current) };
  for (const [key, flag] of Object.entries(changes)) { if (flag) next[key] = true; else delete next[key]; }
  return next;
}

/** `picked` holds changes to apply (see applyPicked), not the whole list. */
export type InstallPatch = { status?: InstallStatus; scheduledDate?: string | null; techEmails?: string[]; notes?: string; picked?: Record<string, boolean> };

/**
 * Validates a change to an install job. Office roles may change everything; technicians may change status, notes, and the pick list.
 * `memberEmails` limits assigned techs to people on the job. Returns an error message instead when something is not allowed.
 */
export function cleanInstallPatch(raw: unknown, options: { office: boolean; memberEmails: string[] }): InstallPatch | { error: string } {
  if (!raw || typeof raw !== "object") return { error: "Nothing to save." };
  const input = raw as Record<string, unknown>;
  const patch: InstallPatch = {};
  if ("status" in input) {
    if (!INSTALL_STATUSES.includes(input.status as InstallStatus)) return { error: "Choose a valid install status." };
    patch.status = input.status as InstallStatus;
  }
  if ("notes" in input) patch.notes = typeof input.notes === "string" ? input.notes.replace(/\r\n?/g, "\n").slice(0, 5000) : "";
  if ("picked" in input) patch.picked = cleanPickedChanges(input.picked);
  if ("scheduledDate" in input) {
    if (!options.office) return { error: "Only the office can change the schedule." };
    if (input.scheduledDate === null || input.scheduledDate === "") patch.scheduledDate = null;
    else { const date = isoDate(input.scheduledDate); if (!date) return { error: "Enter a valid date." }; patch.scheduledDate = date; }
  }
  if ("techEmails" in input) {
    if (!options.office) return { error: "Only the office can assign technicians." };
    if (!Array.isArray(input.techEmails)) return { error: "Choose the technicians." };
    const allowed = new Set(options.memberEmails.map(email => email.toLowerCase()));
    const emails = [...new Set(input.techEmails.filter((email): email is string => typeof email === "string").map(email => email.toLowerCase()))];
    const unknown = emails.find(email => !allowed.has(email));
    if (unknown) return { error: `${unknown} is not on this job.` };
    patch.techEmails = emails.slice(0, 50);
  }
  return patch;
}

/** Status after a change: giving an unscheduled job a date marks it scheduled. */
export function nextInstallStatus(current: InstallStatus, patch: InstallPatch): InstallStatus {
  if (patch.status) return patch.status;
  if (current === "NOT_SCHEDULED" && patch.scheduledDate) return "SCHEDULED";
  return current;
}

// ---------- Device schedule: one row per device on every print ----------

type Print = { id: string; name: string; mimeType: string; layoutJson?: string | null };
type CatalogType = { id: string; name: string; system: string; subtypes: { id: string; name: string; manufacturer?: string; model?: string }[] };

export type ScheduleRow = {
  key: string; printId: string; printName: string; page: number; placementId: string; label: string; device: string; system: string;
  manufacturer: string; model: string; location: string; door: string; quantity: number;
  status: DeviceInstallStatus; statusUpdatedAt: number | null; statusUpdatedBy: string;
};

const text = (value: unknown, max = 160) => typeof value === "string" ? value.trim().replace(/\s+/g, " ").slice(0, max) : "";
const pageOf = (value: unknown) => typeof value === "number" && Number.isInteger(value) && value > 0 ? value : 1;
const compare = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });

export function buildDeviceSchedule(prints: Print[], types: CatalogType[], systems: readonly { id: string; name: string }[]): ScheduleRow[] {
  const catalog = new Map(types.flatMap(type => type.subtypes.map(subtype => [subtype.id, { type, subtype }] as const)));
  const rows: ScheduleRow[] = [];
  for (const print of prints) {
    let layout: unknown;
    try { layout = JSON.parse(print.layoutJson || "[]"); } catch { continue; }
    const record = layout && typeof layout === "object" ? layout as Record<string, unknown> : {};
    const source: unknown[] = Array.isArray(layout) ? layout : Array.isArray(record.placements) ? record.placements : [];
    const packages = new Map((Array.isArray(record.doorPackages) ? record.doorPackages : []).filter((item): item is Record<string, unknown> => !!item && typeof item === "object").map(item => [text(item.id), item]));
    const seen = new Set<string>();
    for (const item of source) {
      if (!item || typeof item !== "object") continue;
      const placement = item as Record<string, unknown>;
      if (!text(placement.typeId) && !text(placement.customName)) continue;
      const page = pageOf(placement.pageNumber), id = text(placement.id, 100);
      if (!id || seen.has(`${page}:${id}`)) continue;
      seen.add(`${page}:${id}`);
      const match = catalog.get(text(placement.subtypeId));
      const type = types.find(entry => entry.id === text(placement.typeId)) || match?.type;
      const door = packages.get(text(placement.doorPackageId));
      rows.push({
        key: `${print.id}:${id}`, printId: print.id, printName: print.name || "Untitled print", page, placementId: id,
        label: text(placement.label) || "Unlabeled",
        device: text(placement.customName) || match?.subtype.name || type?.name || "Custom device",
        system: systems.find(system => system.id === type?.system)?.name || "Custom",
        manufacturer: text(placement.manufacturer ?? match?.subtype.manufacturer), model: text(placement.model ?? match?.subtype.model),
        location: text(placement.locationName) || text(door?.locationName),
        door: door ? [text(door.label), text(door.name)].filter(Boolean).join(" · ") : "",
        quantity: deviceQuantity(placement as Parameters<typeof deviceQuantity>[0]),
        status: isDeviceInstallStatus(placement.installStatus) ? placement.installStatus : "NOT_STARTED",
        statusUpdatedAt: typeof placement.statusUpdatedAt === "number" ? placement.statusUpdatedAt : null,
        statusUpdatedBy: text(placement.statusUpdatedBy, 254),
      });
    }
  }
  return rows.sort((a, b) => compare(a.printName, b.printName) || a.page - b.page || compare(a.label, b.label));
}

/** How many devices are at each install status, and the share that is installed or tested. */
export function scheduleProgress(rows: Pick<ScheduleRow, "status">[]) {
  const counts = Object.fromEntries(DEVICE_INSTALL_STATUSES.map(status => [status, 0])) as Record<DeviceInstallStatus, number>;
  for (const row of rows) counts[row.status] += 1;
  const done = counts.INSTALLED + counts.TESTED;
  return { counts, total: rows.length, done, percent: rows.length ? Math.round(done / rows.length * 100) : 0 };
}

const csvCell = (value: string | number) => {
  const textValue = String(value);
  // Leading = + - @ would run as a formula in Excel; prefix them so labels stay text.
  const safe = /^[=+\-@]/.test(textValue) ? `'${textValue}` : textValue;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

/** The device schedule as a spreadsheet file (opens in Excel or Google Sheets). */
export function scheduleCsv(rows: ScheduleRow[], statusLabel: (status: DeviceInstallStatus) => string) {
  const header = ["Device ID", "Device", "System", "Manufacturer", "Model", "Location", "Door", "Print", "Page", "Qty", "Status", "Status updated", "Updated by"];
  const lines = rows.map(row => [row.label, row.device, row.system, row.manufacturer, row.model, row.location, row.door, row.printName, row.page, row.quantity, statusLabel(row.status),
    row.statusUpdatedAt ? new Date(row.statusUpdatedAt).toISOString().slice(0, 10) : "", row.statusUpdatedBy]);
  return [header, ...lines].map(line => line.map(csvCell).join(",")).join("\r\n") + "\r\n";
}
