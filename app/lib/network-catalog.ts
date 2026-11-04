// Real network equipment for the rack designer: manufacturer, model, typical specs, and product photos.
// Data lives in network-catalog.json so scripts can read it. Photos already bundled in /public are referenced
// directly; for entries with a `photoPage`, `npm run photos:fetch -- --catalog app/lib/network-catalog.json`
// downloads the manufacturer photo and records it in device-photos.json, which this module picks up.
// Specs are typical values for planning; confirm against the current datasheet before ordering.
import catalog from "./network-catalog.json" with { type: "json" };
import photoManifest from "./device-photos.json" with { type: "json" };
import type { DeviceCategory, LibraryItem, RackDevice, RackKind } from "./network-design";

export type Finish = "silver" | "white" | "gray" | "black";
type Entry = { id: string; manufacturer: string; model: string; name: string; category: DeviceCategory | "RACK"; heightU: number; finish: Finish; source: string; photo?: string; photoPage?: string; note?: string; rackKind?: RackKind; fullDepth?: boolean; ports?: number; sfpPorts?: number; powerWatts?: number; poeBudgetWatts?: number };
export type CatalogDevice = LibraryItem & { id: string; manufacturer: string; model: string; finish: Finish; photo: string | null; source: string; note: string };
export type CatalogRack = { id: string; manufacturer: string; model: string; name: string; kind: RackKind; heightU: number; photo: string | null; source: string };

const manifest = photoManifest as Record<string, { photo: string }>;
const entries = catalog as Entry[];
const photoFor = (entry: Entry) => entry.photo || manifest[entry.id]?.photo || null;

export const NETWORK_CATALOG: CatalogDevice[] = entries.filter(entry => entry.category !== "RACK").map(entry => ({
  key: entry.id, id: entry.id, group: entry.manufacturer, manufacturer: entry.manufacturer, model: entry.model, name: entry.name, category: entry.category as DeviceCategory,
  heightU: entry.heightU, fullDepth: entry.fullDepth ?? false, ports: entry.ports ?? 0, sfpPorts: entry.sfpPorts ?? 0, powerWatts: entry.powerWatts ?? 0, poeBudgetWatts: entry.poeBudgetWatts ?? 0, weightLbs: 0,
  finish: entry.finish, photo: photoFor(entry), source: entry.source, note: entry.note ?? "",
}));

export const RACK_CATALOG: CatalogRack[] = entries.filter(entry => entry.category === "RACK").map(entry => ({
  id: entry.id, manufacturer: entry.manufacturer, model: entry.model, name: entry.name, kind: entry.rackKind ?? "FOUR_POST", heightU: entry.heightU, photo: photoFor(entry), source: entry.source,
}));

export const CATALOG_MANUFACTURERS = [...new Set(NETWORK_CATALOG.map(item => item.manufacturer))];

const normalized = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, "");

/** The catalog entry a placed device came from (or was retyped to), matched on manufacturer and model. */
export function findCatalogDevice(device: Pick<RackDevice, "manufacturer" | "model">) {
  if (!device.model) return null;
  const model = normalized(device.model), manufacturer = normalized(device.manufacturer);
  return NETWORK_CATALOG.find(item => normalized(item.model) === model && (!manufacturer || normalized(item.manufacturer) === manufacturer)) || null;
}

export function findCatalogRack(rack: { manufacturer?: string; model?: string }) {
  if (!rack.model) return null;
  return RACK_CATALOG.find(item => normalized(item.model) === normalized(rack.model!) && normalized(item.manufacturer) === normalized(rack.manufacturer || item.manufacturer)) || null;
}

/** Faceplate colors per finish: body, edge, wordmark, and the bezel around ports. */
export const FINISHES: Record<Finish | "default", { body: string; edge: string; text: string; bezel: string }> = {
  silver: { body: "#d9dde1", edge: "#a9b0b8", text: "#56606b", bezel: "#8c949c" },
  white: { body: "#f1f3f4", edge: "#b8bfc6", text: "#5b6670", bezel: "#9aa3ab" },
  gray: { body: "#9ea6ae", edge: "#6f7780", text: "#2f363d", bezel: "#4b5560" },
  black: { body: "#23272d", edge: "#000000", text: "#c3cbd3", bezel: "#4b5560" },
  default: { body: "#2a2f37", edge: "#000000", text: "#aab4be", bezel: "#4b5560" },
};

const WORDMARKS: Record<string, string> = { ubiquiti: "UniFi", cisco: "CISCO", hpearubanetworking: "aruba", fortinet: "FORTINET", sonicwall: "SONICWALL", apc: "APC", leviton: "LEVITON", corning: "CORNING", panduit: "PANDUIT", tripplite: "TRIPP·LITE", middleatlantic: "MIDDLE ATLANTIC", "3xlogic": "3xLOGIC" };

/** Short brand name printed on the drawn faceplate (text only, no logos). */
export function wordmark(manufacturer: string) {
  if (!manufacturer.trim()) return "";
  return WORDMARKS[normalized(manufacturer)] ?? manufacturer.trim().toUpperCase().slice(0, 14);
}
