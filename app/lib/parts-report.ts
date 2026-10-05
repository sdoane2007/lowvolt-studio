import { deviceQuantity } from "./device-quantity.ts";
export type ReportGrouping = "parts" | "location" | "door" | "print";
/** deviceNames holds every name the part goes by (custom name, device kind, device type) so the price book can match any of them. */
export type ReportRow = { key: string; group: string; groupKey: string; system: string; deviceType: string; device: string; deviceNames: string[]; manufacturer: string; model: string; count: number; sheets: { id: string; name: string; labels: string[] }[] };
type Print = { id: string; name: string; mimeType: string; layoutJson?: string | null };
type CatalogType = { id: string; name: string; system: string; subtypes: { id: string; name: string; manufacturer?: string; model?: string }[] };
const text = (value: unknown, max = 160) => typeof value === "string" ? value.trim().replace(/\s+/g," ").slice(0,max) : "";
const dataWallPlates: Record<string, string> = {
  "cat6": "Single Data Wall Plate (1-port)",
  "dual-data-drop": "Dual Data Wall Plate (2-port)",
  "quad-data-drop": "Quad Data Wall Plate (4-port)",
};
const normalized = (value: string) => value.toLocaleLowerCase();
const pageOf = (value: unknown) => typeof value === "number" && Number.isInteger(value) && value > 0 ? value : 1;
const compare = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
const uniqueNames = (names: (string | undefined)[]) => [...new Set(names.map(name => text(name)).filter(Boolean))];
export function buildDeviceReport(prints: Print[], grouping: ReportGrouping, types: CatalogType[], systems: readonly { id: string; name: string }[]): ReportRow[] {
  const rows = new Map<string, ReportRow>();
  const catalog = new Map(types.flatMap(type => type.subtypes.map(subtype => [subtype.id, {type,subtype}] as const)));
  for (const print of prints) {
    let layout;
    try { layout = JSON.parse(print.layoutJson || "[]"); } catch { continue; }
    const source = Array.isArray(layout) ? layout : Array.isArray(layout?.placements) ? layout.placements : [];
    const packages = new Map<string, Record<string, unknown>>((Array.isArray(layout?.doorPackages) ? layout.doorPackages : []).filter((item: unknown) => item && typeof item === "object").map((item: Record<string, unknown>) => [text(item.id), item]));
    const seen = new Set<string>();
    for (const placement of source) {
      if (!placement || typeof placement !== "object" || (!text(placement.typeId) && !text(placement.customName))) continue;
      const page = pageOf(placement.pageNumber), id = text(placement.id);
      const identity = `${page}:${id}`;
      if (id && seen.has(identity)) continue;
      if (id) seen.add(identity);
      const match = catalog.get(text(placement.subtypeId));
      const type = types.find(type => type.id === text(placement.typeId)) || match?.type;
      const system = systems.find(system => system.id === type?.system)?.name || "Custom";
      const deviceType = type?.name || "Custom device";
      // Saved specifications take precedence over the original library icon.
      const manufacturer = text(placement.manufacturer ?? match?.subtype.manufacturer) || "Not specified";
      const model = text(placement.model ?? match?.subtype.model) || "Not specified";
      const specified = manufacturer !== "Not specified" && model !== "Not specified";
      const device = text(placement.customName) || (specified ? deviceType : match?.subtype.name || deviceType);
      const candidate = packages.get(text(placement.doorPackageId));
      const door = candidate && pageOf(candidate.pageNumber) === page ? candidate : undefined;
      const doorName = door ? [text(door.label),text(door.name)].filter(Boolean).join(" · ") : "Unassigned devices";
      const location = text(placement.locationName) || text(door?.locationName) || "Location not specified";
      const sheetName = `${print.name || "Untitled print"}${print.mimeType === "application/pdf" ? ` · Page ${page}` : ""}`;
      const group = grouping === "print" ? print.name || "Untitled print" : grouping === "door" ? `${sheetName} · ${doorName}${door?.locationName ? ` · ${text(door.locationName)}` : ""}` : grouping === "location" ? `${sheetName} · ${location}` : "All parts";
      const groupKey = grouping === "print" ? JSON.stringify([print.id]) : grouping === "door" ? JSON.stringify([print.id,page,door ? text(door.id) : "unassigned"]) : grouping === "location" ? JSON.stringify([print.id,page,normalized(location)]) : "all";
      const partKey = specified ? [system,normalized(manufacturer),normalized(model)] : [system,text(placement.typeId),text(placement.subtypeId),normalized(device),normalized(manufacturer),normalized(model)];
      const key = JSON.stringify([groupKey,...partKey]);
      let row = rows.get(key);
      if (!row) { row = {key,group,groupKey,system,deviceType,device,deviceNames:[],manufacturer,model,count:0,sheets:[]}; rows.set(key,row); }
      row.deviceNames = uniqueNames([...row.deviceNames, text(placement.customName), match?.subtype.name, deviceType]);
      const quantity = deviceQuantity(placement);
      row.count += quantity;
      let sheet = row.sheets.find(sheet => sheet.id === print.id);
      if (!sheet) { sheet = {id:print.id,name:print.name || "Untitled print",labels:[]}; row.sheets.push(sheet); }
      const detail = [print.mimeType === "application/pdf" ? `Page ${page}` : "", `${text(placement.label) || "Unlabeled device"}${quantity > 1 ? ` (Qty ${quantity})` : ""}`, location, door ? doorName : ""].filter(Boolean).join(" · ");
      sheet.labels.push(detail);
      // Derive one matching plate per drop location, including existing layouts.
      // Keep the source label/location so all report groupings and PDF exports agree.
      const plateName = text(placement.typeId) === "data" ? dataWallPlates[text(placement.subtypeId)] : undefined;
      if (plateName) {
        const plateKey = JSON.stringify([groupKey, "automatic-data-wall-plate", text(placement.subtypeId)]);
        let plate = rows.get(plateKey);
        if (!plate) {
          plate = { key: plateKey, group, groupKey, system, deviceType: "Wall Plate", device: plateName, deviceNames: [plateName, "Wall Plate"], manufacturer: "Not specified", model: "Not specified", count: 0, sheets: [] };
          rows.set(plateKey, plate);
        }
        plate.count += quantity;
        let plateSheet = plate.sheets.find(sheet => sheet.id === print.id);
        if (!plateSheet) { plateSheet = { id: print.id, name: print.name || "Untitled print", labels: [] }; plate.sheets.push(plateSheet); }
        plateSheet.labels.push(detail);
      }
    }
  }
  return [...rows.values()].map(row => ({...row,sheets:row.sheets.map(sheet => ({...sheet,labels:sheet.labels.sort(compare)}))})).sort((a,b) => compare(a.group,b.group) || compare(a.groupKey,b.groupKey) || compare(a.system,b.system) || compare(a.manufacturer,b.manufacturer) || compare(a.model,b.model) || compare(a.device,b.device));
}
