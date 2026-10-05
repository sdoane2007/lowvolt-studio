// Shared price book logic used by the API, the price book page, and project estimates.
// Kept free of framework imports so it can be unit tested directly in Node.

export type PriceBookItem = {
  id: string;
  partNumber: string;
  manufacturer: string;
  model: string;
  description: string;
  category: string;
  vendor: string;
  unit: string;
  unitCost: number | null;
  unitSell: number | null;
  laborHours: number | null;
  /** Job names this part prices, separated by ";": generic device names (Fixed Dome) and/or job model names (Signo 20). */
  takeoffDevice: string;
  notes: string;
  active: boolean;
  updatedAt: number;
};

export type PriceBookItemInput = Omit<PriceBookItem, "id" | "updatedAt">;
export type PriceBookSettings = { laborRate: number | null; defaultMarkupPercent: number | null };

export const PRICE_BOOK_CATEGORIES = ["Access", "Video", "Intrusion", "Fire Alarm", "Network", "Power", "AV / Paging", "Specialty", "Cable & Wire", "Hardware & Consumables", "Labor & Services", "Other"] as const;

const text = (value: unknown, max: number) => typeof value === "string" ? value.trim().replace(/\s+/g, " ").slice(0, max) : typeof value === "number" && Number.isFinite(value) ? String(value).slice(0, max) : "";
const normalized = (value: string) => value.toLocaleLowerCase().replace(/[^a-z0-9]+/g, "");

/** Splits a takeoff field into its entries ("Fixed Dome; Signo 20" → two entries). */
export function takeoffEntries(value: string) {
  const seen = new Set<string>();
  return value.split(";").map(entry => entry.trim()).filter(entry => {
    const key = normalized(entry);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Adds one job name to a takeoff field without duplicating it. */
export function addTakeoffEntry(value: string, entry: string) {
  return takeoffEntries(`${value};${entry}`).join("; ");
}

/** Parses money or hour values such as "$1,250.50" and rejects negatives and non-numbers. */
export function parseAmount(value: unknown, max = 10_000_000): number | null {
  if (typeof value === "number") return Number.isFinite(value) && value >= 0 && value <= max ? Math.round(value * 10000) / 10000 : null;
  if (typeof value !== "string") return null;
  const cleaned = value.trim().replace(/[$,\s]/g, "").replace(/%$/, "");
  if (!cleaned || !/^\d*\.?\d+$/.test(cleaned)) return null;
  return parseAmount(Number(cleaned), max);
}

export function cleanPriceBookItem(raw: Record<string, unknown>): PriceBookItemInput | null {
  const item: PriceBookItemInput = {
    partNumber: text(raw.partNumber, 80),
    manufacturer: text(raw.manufacturer, 80),
    model: text(raw.model, 120),
    description: text(raw.description, 240),
    category: text(raw.category, 60),
    vendor: text(raw.vendor, 80),
    unit: text(raw.unit, 20) || "ea",
    unitCost: parseAmount(raw.unitCost),
    unitSell: parseAmount(raw.unitSell),
    laborHours: parseAmount(raw.laborHours, 10_000),
    takeoffDevice: takeoffEntries(text(raw.takeoffDevice, 1000)).join("; "),
    notes: text(raw.notes, 1000),
    active: raw.active !== false && raw.active !== "false" && raw.active !== 0,
  };
  return item.partNumber || item.model || item.description ? item : null;
}

/** The sell price used on estimates: an explicit sell price, otherwise cost plus the default markup. */
export function effectiveSell(item: Pick<PriceBookItem, "unitCost" | "unitSell">, settings: PriceBookSettings): number | null {
  if (item.unitSell != null) return item.unitSell;
  if (item.unitCost == null) return null;
  return roundMoney(item.unitCost * (1 + (settings.defaultMarkupPercent ?? 0) / 100));
}

export function roundMoney(value: number) { return Math.round(value * 100) / 100; }

export function marginPercent(cost: number | null, sell: number | null) {
  if (cost == null || sell == null || sell <= 0) return null;
  return Math.round(((sell - cost) / sell) * 1000) / 10;
}

/** Identity used to upsert imported rows so re-importing a vendor list updates rather than duplicates. */
export function itemIdentity(item: Pick<PriceBookItemInput, "partNumber" | "manufacturer" | "model" | "description">) {
  if (item.partNumber) return `pn:${normalized(item.partNumber)}`;
  if (item.model) return `mm:${normalized(item.manufacturer)}:${normalized(item.model)}`;
  return `d:${normalized(item.description)}`;
}

// ---------- CSV ----------

export function parseCsv(source: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], field = "", quoted = false;
  const input = source.replace(/^\uFEFF/, "");
  for (let index = 0; index < input.length; index++) {
    const char = input[index];
    if (quoted) {
      if (char === '"' && input[index + 1] === '"') { field += '"'; index++; }
      else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"' && field === "") quoted = true;
    else if (char === ",") { row.push(field); field = ""; }
    else if (char === "\n" || char === "\r") {
      if (char === "\r" && input[index + 1] === "\n") index++;
      row.push(field); field = "";
      if (row.some(cell => cell.trim())) rows.push(row);
      row = [];
    } else field += char;
  }
  row.push(field);
  if (row.some(cell => cell.trim())) rows.push(row);
  return rows;
}

const csvCell = (value: unknown) => { const cell = value == null ? "" : String(value); return /[",\r\n]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell; };
export const toCsv = (rows: unknown[][]) => rows.map(row => row.map(csvCell).join(",")).join("\r\n");

type Field = keyof PriceBookItemInput;
export const IMPORT_FIELDS: { field: Field; label: string; aliases: string[] }[] = [
  { field: "partNumber", label: "Part Number", aliases: ["part number", "part #", "part no", "partno", "part", "sku", "item", "item number", "item #", "item code", "product code", "catalog number", "number"] },
  { field: "manufacturer", label: "Manufacturer", aliases: ["manufacturer", "mfr", "mfg", "brand", "make"] },
  { field: "model", label: "Model", aliases: ["model", "model number", "model #", "mfr part number", "manufacturer part number", "mpn", "mfg part"] },
  { field: "description", label: "Description", aliases: ["description", "desc", "name", "item name", "product name", "short description"] },
  { field: "category", label: "Category", aliases: ["category", "system", "type", "class", "group", "phase"] },
  { field: "vendor", label: "Vendor", aliases: ["vendor", "supplier", "distributor", "preferred vendor"] },
  { field: "unit", label: "Unit", aliases: ["unit", "uom", "unit of measure", "units"] },
  { field: "unitCost", label: "Unit Cost", aliases: ["unit cost", "cost", "our cost", "dealer cost", "net cost", "purchase cost", "buy price"] },
  { field: "unitSell", label: "Unit Sell", aliases: ["unit sell", "sell", "sell price", "unit price", "price", "msrp", "list price", "retail", "sales price"] },
  { field: "laborHours", label: "Labor Hours", aliases: ["labor hours", "labor", "hours", "install hours", "labor hrs", "hrs", "install time", "labor units"] },
  { field: "takeoffDevice", label: "Takeoff Device", aliases: ["takeoff device", "takeoff", "device", "device type", "also matches", "match aliases", "aliases"] },
  { field: "notes", label: "Notes", aliases: ["notes", "note", "comments", "comment", "long description"] },
];

/** Maps spreadsheet headers to price book fields using common names from distributor and estimating exports. */
export function mapImportHeaders(headers: string[]): Partial<Record<Field, number>> {
  const mapping: Partial<Record<Field, number>> = {};
  const keys = headers.map(header => header.toLocaleLowerCase().replace(/[_\-.]+/g, " ").replace(/\s+/g, " ").trim());
  // Exact alias matches win before looser "contains" matches so "Unit Cost" never lands in "Unit".
  for (const pass of ["exact", "contains"] as const) {
    for (const { field, aliases } of IMPORT_FIELDS) {
      if (mapping[field] != null) continue;
      const used = new Set(Object.values(mapping));
      const index = keys.findIndex((key, position) => !used.has(position) && aliases.some(alias => pass === "exact" ? key === alias : alias.length > 3 && key.includes(alias)));
      if (index >= 0) mapping[field] = index;
    }
  }
  return mapping;
}

export type ImportPreview = { items: PriceBookItemInput[]; skipped: number; mapping: Partial<Record<Field, number>>; headers: string[] };

export function prepareImport(csv: string): ImportPreview {
  const [headers = [], ...body] = parseCsv(csv);
  const mapping = mapImportHeaders(headers);
  const items: PriceBookItemInput[] = [];
  let skipped = 0;
  for (const cells of body) {
    const raw: Record<string, unknown> = {};
    for (const [field, index] of Object.entries(mapping)) raw[field] = cells[index as number] ?? "";
    const item = cleanPriceBookItem(raw);
    if (item) items.push(item); else skipped++;
  }
  return { items, skipped, mapping, headers };
}

export const EXPORT_HEADERS = IMPORT_FIELDS.map(({ label }) => label).concat("Active");
export function exportPriceBookCsv(items: PriceBookItem[]) {
  return toCsv([EXPORT_HEADERS, ...items.map(item => [...IMPORT_FIELDS.map(({ field }) => item[field] ?? ""), item.active ? "true" : "false"])]);
}

// ---------- Matching ----------

type PartRow = { key: string; system: string; device: string; manufacturer: string; model: string; count: number; deviceNames?: string[] };
type MatchRow = Pick<PartRow, "device" | "manufacturer" | "model" | "deviceNames">;
/** How a takeoff row found its price: a job name saved on the part, the exact model or part number, a part number inside a longer model name, or a generic device name. */
export type MatchKind = "linked" | "model" | "partial" | "device";
export type ItemMatch = { item: PriceBookItem | null; matchedBy: MatchKind | null; ambiguous: boolean };

const NOT_SPECIFIED = "Not specified";
const NO_MATCH: ItemMatch = { item: null, matchedBy: null, ambiguous: false };
const AMBIGUOUS: ItemMatch = { item: null, matchedBy: null, ambiguous: true };
// Ratings and specs ("Cat6", "250V", "4MP", "24-Port") appear in many unrelated parts, so they never count as part numbers.
const SPEC_WORD = /^(cat\d+[a-z]?|\d{1,3}(mp|mm|in|v|vac|vdc|a|amp|w|awg|port|ports|gang|k|p|x|gb|g|u|ah|hz|db|lbs?|pk|pack)|\d+(ft|m))$/;

/** "Hanwha" matches "Hanwha Vision", "HID" matches "HID Global"; a blank manufacturer matches anything. */
export function sameManufacturer(a: string, b: string) {
  const left = normalized(a), right = normalized(b);
  if (!left || !right || left === right) return true;
  return Math.min(left.length, right.length) >= 3 && (left.includes(right) || right.includes(left));
}

/** Pieces of a model string that look like part numbers: "5320-W 15A Duplex" → ["5320w"]; kits give one piece per component. */
function partTokens(value: string) {
  return [...new Set(value.split(/[\s+,;&()×]+/).map(normalized).filter(token => token.length >= 4 && /\d/.test(token) && !SPEC_WORD.test(token)))];
}

const hasPrice = (item: PriceBookItem) => item.unitSell != null || item.unitCost != null;
/** Among copies of the same part (for example, the same model from two vendors), use a priced one, then the most recently updated. */
function best(items: PriceBookItem[]) {
  return [...items].sort((a, b) => Number(hasPrice(b)) - Number(hasPrice(a)) || b.updatedAt - a.updatedAt)[0] ?? null;
}

/** Picks one item, preferring the row's manufacturer. Different manufacturers with nothing to choose between them are ambiguous. */
function resolve(candidates: PriceBookItem[], manufacturer: string, matchedBy: MatchKind): ItemMatch {
  const unique = [...new Set(candidates)];
  if (!unique.length) return NO_MATCH;
  const sameMaker = manufacturer ? unique.filter(item => sameManufacturer(item.manufacturer, manufacturer)) : [];
  // A loose part-number match is only trusted from the same manufacturer.
  if (matchedBy === "partial" && manufacturer && !sameMaker.length) return NO_MATCH;
  const pool = sameMaker.length ? sameMaker : unique;
  const makers = pool.map(item => item.manufacturer).filter(maker => normalized(maker));
  if (makers.some(maker => !sameManufacturer(maker, makers[0]))) return AMBIGUOUS;
  return { item: best(pool), matchedBy, ambiguous: false };
}

function add(map: Map<string, PriceBookItem[]>, key: string, item: PriceBookItem) {
  if (!key) return;
  const list = map.get(key);
  if (list) { if (!list.includes(item)) list.push(item); } else map.set(key, [item]);
}

/**
 * Finds the price book item for a takeoff row, in order:
 * 1. a job model name saved on the part's takeoff field ("linked"),
 * 2. the exact model or part number,
 * 3. a part number inside a longer model name ("5320-W 15A Duplex" → 5320-W), same manufacturer only, unless the model is a kit of several priced parts,
 * 4. a generic device name on the part's takeoff field, trying the custom name, device kind, and device type.
 */
export function createMatcher(items: PriceBookItem[]) {
  const linked = new Map<string, PriceBookItem[]>(), byModel = new Map<string, PriceBookItem[]>(), byToken = new Map<string, PriceBookItem[]>();
  for (const item of items.filter(item => item.active)) {
    for (const entry of takeoffEntries(item.takeoffDevice)) add(linked, normalized(entry), item);
    add(byModel, normalized(item.model), item);
    add(byModel, normalized(item.partNumber), item);
    for (const token of [...partTokens(item.model), ...partTokens(item.partNumber)]) add(byToken, token, item);
  }
  return (row: MatchRow): ItemMatch => {
    const model = row.model === NOT_SPECIFIED ? "" : row.model;
    const manufacturer = row.manufacturer === NOT_SPECIFIED ? "" : row.manufacturer;
    let ambiguous = false;
    const attempt = (result: ItemMatch) => { if (result.ambiguous) ambiguous = true; return result.item ? result : null; };
    if (model) {
      const key = normalized(model);
      const found = attempt(resolve(linked.get(key) || [], manufacturer, "linked")) || attempt(resolve(byModel.get(key) || [], manufacturer, "model"));
      if (found) return found;
      const hits = partTokens(model).map(token => byToken.get(token) || []).filter(list => list.length);
      const distinct = new Set(hits.map(list => list.map(item => item.id).sort().join("|")));
      if (distinct.size === 1) { const partial = attempt(resolve(hits[0], manufacturer, "partial")); if (partial) return partial; }
      else if (distinct.size > 1) ambiguous = true;
    }
    for (const name of [row.device, ...(row.deviceNames || [])]) {
      const candidates = linked.get(normalized(name));
      if (!candidates?.length) continue;
      const preferred = manufacturer ? candidates.filter(item => sameManufacturer(item.manufacturer, manufacturer)) : [];
      return { item: best(preferred.length ? preferred : candidates), matchedBy: "device", ambiguous: false };
    }
    return ambiguous ? AMBIGUOUS : NO_MATCH;
  };
}

/** Compatibility wrapper that returns only the matched item. */
export function createItemMatcher(items: PriceBookItem[]) {
  const match = createMatcher(items);
  return (row: MatchRow): PriceBookItem | null => match(row).item;
}

/** The job name to save on a price book part so this row matches it next time: the model if one was chosen, otherwise the device name. */
export function linkNameForRow(row: Pick<PartRow, "device" | "model">) {
  return row.model && row.model !== NOT_SPECIFIED ? row.model : row.device;
}

// ---------- Estimates ----------

export type EstimateLine = PartRow & { item: PriceBookItem | null; matchedBy: MatchKind | null; ambiguous: boolean; unitCost: number | null; unitSell: number | null; laborHours: number | null; extCost: number | null; extSell: number | null; extLabor: number | null };
export type Estimate = { lines: EstimateLine[]; materialCost: number; materialSell: number; laborHours: number; laborSell: number; total: number; unpriced: number };

export function buildEstimate(rows: PartRow[], items: PriceBookItem[], settings: PriceBookSettings): Estimate {
  const match = createMatcher(items);
  const lines = rows.map(row => {
    const { item, matchedBy, ambiguous } = match(row);
    const unitCost = item?.unitCost ?? null, unitSell = item ? effectiveSell(item, settings) : null, laborHours = item?.laborHours ?? null;
    return { ...row, item, matchedBy, ambiguous, unitCost, unitSell, laborHours, extCost: unitCost == null ? null : roundMoney(unitCost * row.count), extSell: unitSell == null ? null : roundMoney(unitSell * row.count), extLabor: laborHours == null ? null : Math.round(laborHours * row.count * 100) / 100 };
  });
  const sum = (values: (number | null)[]) => values.reduce<number>((total, value) => total + (value ?? 0), 0);
  const materialCost = roundMoney(sum(lines.map(line => line.extCost)));
  const materialSell = roundMoney(sum(lines.map(line => line.extSell)));
  const laborHours = Math.round(sum(lines.map(line => line.extLabor)) * 100) / 100;
  const laborSell = roundMoney(laborHours * (settings.laborRate ?? 0));
  return { lines, materialCost, materialSell, laborHours, laborSell, total: roundMoney(materialSell + laborSell), unpriced: lines.filter(line => line.unitSell == null).length };
}
