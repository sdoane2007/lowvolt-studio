import test from "node:test";
import assert from "node:assert/strict";
import { buildEstimate, cleanPriceBookItem, effectiveSell, exportPriceBookCsv, itemIdentity, mapImportHeaders, marginPercent, parseAmount, parseCsv, prepareImport } from "../app/lib/price-book.ts";

const item = (extra = {}) => ({ id: extra.id || "i", partNumber: "", manufacturer: "", model: "", description: "", category: "", vendor: "", unit: "ea", unitCost: null, unitSell: null, laborHours: null, takeoffDevice: "", notes: "", active: true, updatedAt: 0, ...extra });
const row = (extra = {}) => ({ key: extra.key || "r", system: "Access", device: "Card Reader", manufacturer: "Not specified", model: "Not specified", count: 1, ...extra });

test("amounts accept currency formatting and reject negatives or text", () => {
  assert.equal(parseAmount("$1,250.50"), 1250.5);
  assert.equal(parseAmount(" 35% "), 35);
  assert.equal(parseAmount(".75"), 0.75);
  assert.equal(parseAmount("-4"), null);
  assert.equal(parseAmount("call"), null);
  assert.equal(parseAmount(""), null);
  assert.equal(parseAmount(20_000, 10_000), null);
});

test("CSV parsing handles quotes, embedded commas, newlines, CRLF and a BOM", () => {
  const rows = parseCsv('﻿Part,Desc\r\n"HID-20","Reader, ""Signo"" 20\nwall"\r\n\r\nX,Y');
  assert.deepEqual(rows, [["Part", "Desc"], ["HID-20", 'Reader, "Signo" 20\nwall'], ["X", "Y"]]);
});

test("headers from distributor exports map to the right fields", () => {
  const headers = ["Item #", "Mfr", "Mfr Part Number", "Description", "Unit Cost", "Unit Price", "Labor Hrs", "UOM", "Supplier"];
  const mapping = mapImportHeaders(headers);
  assert.equal(mapping.partNumber, 0);
  assert.equal(mapping.manufacturer, 1);
  assert.equal(mapping.model, 2);
  assert.equal(mapping.description, 3);
  assert.equal(mapping.unitCost, 4);
  assert.equal(mapping.unitSell, 5);
  assert.equal(mapping.laborHours, 6);
  assert.equal(mapping.unit, 7);
  assert.equal(mapping.vendor, 8);
});

test("import skips blank rows and keeps money values numeric", () => {
  const preview = prepareImport("Part Number,Manufacturer,Model,Cost,Sell,Labor\nA1,HID,Signo 20,$210.00,$315,1.5\n,,,,,\n,,,$5,,\nB2,Axis,P3265,\"1,099.00\",,2");
  assert.equal(preview.items.length, 2);
  assert.equal(preview.skipped, 1);
  assert.equal(preview.items[1].unitCost, 1099);
  assert.equal(preview.items[1].unitSell, null);
  assert.equal(preview.items[0].laborHours, 1.5);
});

test("exported CSV re-imports with the same values", () => {
  const original = item({ partNumber: "A1", manufacturer: "HID", model: "Signo 20", description: 'Reader, "wall"', unitCost: 210, unitSell: 315, laborHours: 1.5, takeoffDevice: "Wall Reader" });
  const [imported] = prepareImport(exportPriceBookCsv([original])).items;
  for (const field of ["partNumber", "manufacturer", "model", "description", "unitCost", "unitSell", "laborHours", "takeoffDevice", "active"]) assert.equal(imported[field], original[field], field);
});

test("items need an identifier and identity ignores case and punctuation", () => {
  assert.equal(cleanPriceBookItem({ unitCost: 5 }), null);
  assert.equal(itemIdentity({ partNumber: "HID-920PTNNEK", manufacturer: "", model: "", description: "" }), itemIdentity({ partNumber: "hid 920ptnnek", manufacturer: "x", model: "y", description: "" }));
  assert.notEqual(itemIdentity({ partNumber: "", manufacturer: "HID", model: "A", description: "" }), itemIdentity({ partNumber: "", manufacturer: "Axis", model: "A", description: "" }));
});

test("sell price falls back to cost plus default markup, and margin is computed on sell", () => {
  assert.equal(effectiveSell({ unitCost: 100, unitSell: 150 }, { defaultMarkupPercent: 30, laborRate: null }), 150);
  assert.equal(effectiveSell({ unitCost: 100, unitSell: null }, { defaultMarkupPercent: 30, laborRate: null }), 130);
  assert.equal(effectiveSell({ unitCost: null, unitSell: null }, { defaultMarkupPercent: 30, laborRate: null }), null);
  assert.equal(marginPercent(100, 125), 20);
});

test("estimate matches by make and model, then model or part number, then generic takeoff device", () => {
  const items = [
    item({ id: "hid", manufacturer: "HID", model: "Signo 20", unitCost: 200, unitSell: 300, laborHours: 1 }),
    item({ id: "pn", partNumber: "P3265-LVE", manufacturer: "Axis", model: "P3265", unitCost: 800, laborHours: 2 }),
    item({ id: "generic", description: "Generic reader", takeoffDevice: "Wall Reader", unitCost: 100, unitSell: 150, laborHours: 0.5 }),
    item({ id: "inactive", takeoffDevice: "Mullion Reader", unitSell: 99, active: false }),
  ];
  const estimate = buildEstimate([
    row({ key: "a", manufacturer: "hid", model: "SIGNO 20", count: 3 }),
    row({ key: "b", manufacturer: "Not specified", model: "p3265-lve", count: 2 }),
    row({ key: "c", device: "Wall Reader", count: 4 }),
    row({ key: "d", device: "Mullion Reader", count: 1 }),
  ], items, { laborRate: 95, defaultMarkupPercent: 25 });
  assert.deepEqual(estimate.lines.map(line => line.item?.id ?? null), ["hid", "pn", "generic", null]);
  assert.equal(estimate.lines[1].unitSell, 1000);
  assert.equal(estimate.materialCost, 3 * 200 + 2 * 800 + 4 * 100);
  assert.equal(estimate.materialSell, 3 * 300 + 2 * 1000 + 4 * 150);
  assert.equal(estimate.laborHours, 3 + 4 + 2);
  assert.equal(estimate.laborSell, 9 * 95);
  assert.equal(estimate.total, estimate.materialSell + estimate.laborSell);
  assert.equal(estimate.unpriced, 1);
});

test("a model shared by two manufacturers is not guessed without the manufacturer", () => {
  const items = [item({ id: "a", manufacturer: "A", model: "100", unitSell: 1 }), item({ id: "b", manufacturer: "B", model: "100", unitSell: 2 })];
  const estimate = buildEstimate([row({ model: "100" }), row({ key: "x", manufacturer: "B", model: "100" })], items, { laborRate: null, defaultMarkupPercent: null });
  assert.equal(estimate.lines[0].item, null);
  assert.equal(estimate.lines[1].item.id, "b");
});
