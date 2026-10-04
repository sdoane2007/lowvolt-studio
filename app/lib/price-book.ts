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
    takeoffDevice: text(raw.takeoffDevice, 120),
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
  const input = source.replace(/^﻿/, "");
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
  { field: "takeoffDevice", label: "Takeoff Device", aliases: ["takeoff device", "takeoff", "device", "device type"] },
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

// ---------- Estimates ----------

type PartRow = { key: string; system: string; device: string; manufacturer: string; model: string; count: number };
export type EstimateLine = PartRow & { item: PriceBookItem | null; unitCost: number | null; unitSell: number | null; laborHours: number | null; extCost: number | null; extSell: number | null; extLabor: number | null };
export type Estimate = { lines: EstimateLine[]; materialCost: number; materialSell: number; laborHours: number; laborSell: number; total: number; unpriced: number };

const NOT_SPECIFIED = "Not specified";

/** Finds the price book item for a takeoff row: manufacturer + model, then model or part number, then the generic takeoff device. */
export function createItemMatcher(items: PriceBookItem[]) {
  const byMakeModel = new Map<string, PriceBookItem>(), byModel = new Map<string, PriceBookItem | null>(), byDevice = new Map<string, PriceBookItem>();
  const remember = (map: Map<string, PriceBookItem | null>, key: string, item: PriceBookItem) => { if (!key) return; map.set(key, map.has(key) && map.get(key) !== item ? null : item); };
  for (const item of items.filter(item => item.active)) {
    if (item.model) byMakeModel.set(`${normalized(item.manufacturer)}:${normalized(item.model)}`, item);
    remember(byModel, normalized(item.model), item);
    if (item.partNumber && normalized(item.partNumber) !== normalized(item.model)) remember(byModel, normalized(item.partNumber), item);
    if (item.takeoffDevice && !byDevice.has(normalized(item.takeoffDevice))) byDevice.set(normalized(item.takeoffDevice), item);
  }
  return (row: Pick<PartRow, "device" | "manufacturer" | "model">): PriceBookItem | null => {
    const model = row.model === NOT_SPECIFIED ? "" : normalized(row.model);
    const manufacturer = row.manufacturer === NOT_SPECIFIED ? "" : normalized(row.manufacturer);
    if (model) {
      const exact = byMakeModel.get(`${manufacturer}:${model}`) || byModel.get(model);
      if (exact) return exact;
    }
    return byDevice.get(normalized(row.device)) || null;
  };
}

export function buildEstimate(rows: PartRow[], items: PriceBookItem[], settings: PriceBookSettings): Estimate {
  const match = createItemMatcher(items);
  const lines = rows.map(row => {
    const item = match(row);
    const unitCost = item?.unitCost ?? null, unitSell = item ? effectiveSell(item, settings) : null, laborHours = item?.laborHours ?? null;
    return { ...row, item, unitCost, unitSell, laborHours, extCost: unitCost == null ? null : roundMoney(unitCost * row.count), extSell: unitSell == null ? null : roundMoney(unitSell * row.count), extLabor: laborHours == null ? null : Math.round(laborHours * row.count * 100) / 100 };
  });
  const sum = (values: (number | null)[]) => values.reduce<number>((total, value) => total + (value ?? 0), 0);
  const materialCost = roundMoney(sum(lines.map(line => line.extCost)));
  const materialSell = roundMoney(sum(lines.map(line => line.extSell)));
  const laborHours = Math.round(sum(lines.map(line => line.extLabor)) * 100) / 100;
  const laborSell = roundMoney(laborHours * (settings.laborRate ?? 0));
  return { lines, materialCost, materialSell, laborHours, laborSell, total: roundMoney(materialSell + laborSell), unpriced: lines.filter(line => line.unitSell == null).length };
}
