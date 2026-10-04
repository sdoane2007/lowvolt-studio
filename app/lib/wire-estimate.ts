import { deviceQuantity } from "./device-quantity.ts";
export type DeviceWire = { type: string; lengthFeet: number | null; runs: number; overagePercent: number; excluded?: boolean };
export const WIRE_TYPES = ["Cat6", "Cat6A", "Cat5e", "18/2", "18/4", "22/2", "22/4", "22/6", "22/8", "16/2", "16/4", "18/2 FPLP", "18/4 FPLP", "RG6", "RG59", "OS2 fiber", "OM4 fiber"];
export const emptyWire = (): DeviceWire => ({ type: "", lengthFeet: null, runs: 1, overagePercent: 25 });
export function validWire(value: unknown): value is DeviceWire {
  if (!value || typeof value !== "object") return false;
  const v = value as DeviceWire;
  return typeof v.type === "string" && v.type.length <= 80 && (v.lengthFeet === null || (typeof v.lengthFeet === "number" && Number.isFinite(v.lengthFeet) && v.lengthFeet >= 0 && v.lengthFeet <= 100000)) && Number.isInteger(v.runs) && v.runs >= 1 && v.runs <= 100 && typeof v.overagePercent === "number" && Number.isFinite(v.overagePercent) && v.overagePercent >= 0 && v.overagePercent <= 100 && (v.excluded === undefined || typeof v.excluded === "boolean");
}
export const roundedWireFeet = (feet: number) => Math.ceil(Number(feet.toFixed(6)));
export function wireFeet(wire: DeviceWire) {
  const base = (wire.lengthFeet || 0) * wire.runs;
  return { base, total: base * (1 + wire.overagePercent / 100) };
}
export type WireRow = { key: string; printId: string; printName: string; type: string; devices: number; runs: number; base: number; total: number };
export function buildWireEstimate(prints: { id: string; name: string; layoutJson?: string | null }[]) {
  const rows = new Map<string, WireRow>(), totals = new Map<string, WireRow>();
  const missing: { printId: string; printName: string; label: string; page: number }[] = [];
  let excluded = 0;
  for (const print of prints) {
    let layout;
    try { layout = JSON.parse(print.layoutJson || "[]"); } catch { missing.push({ printId: print.id, printName: print.name, label: "Unreadable device layout", page: 1 }); continue; }
    const devices = Array.isArray(layout) ? layout : Array.isArray(layout?.placements) ? layout.placements : [];
    const seen = new Set<string>();
    for (const device of devices) {
      if (!device || typeof device !== "object" || (!device.typeId && !device.customName)) continue;
      const page = Number.isInteger(device.pageNumber) && device.pageNumber > 0 ? device.pageNumber : 1;
      const identity = JSON.stringify([page, device.id]);
      if (device.id && seen.has(identity)) continue;
      seen.add(identity);
      const wire = device.wireEstimate;
      if (validWire(wire) && wire.excluded) { excluded++; continue; }
      if (!validWire(wire) || !wire.type.trim() || !wire.lengthFeet) { missing.push({ printId: print.id, printName: print.name, label: device.label || "Unlabeled device", page }); continue; }
      const type = wire.type.trim().replace(/\s+/g, " "), normalized = type.toLowerCase(), key = JSON.stringify([print.id, normalized]);
      const feet = wireFeet(wire), quantity = deviceQuantity(device);
      for (const [map, rowKey] of [[rows, key], [totals, normalized]] as const) {
        const row = map.get(rowKey) || { key: rowKey, printId: print.id, printName: print.name, type, devices: 0, runs: 0, base: 0, total: 0 };
        row.devices += quantity; row.runs += wire.runs * quantity; row.base += feet.base * quantity; row.total += feet.total * quantity; map.set(rowKey, row);
      }
    }
  }
  const sort = (a: WireRow, b: WireRow) => a.printName.localeCompare(b.printName) || a.printId.localeCompare(b.printId) || a.type.localeCompare(b.type);
  return { rows: [...rows.values()].sort(sort), totals: [...totals.values()].sort((a,b) => a.type.localeCompare(b.type)), missing, excluded };
}
