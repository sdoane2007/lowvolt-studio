import test from "node:test";
import assert from "node:assert/strict";
import { addTakeoffEntry, buildEstimate, cleanPriceBookItem, effectiveSell, exportPriceBookCsv, itemIdentity, linkNameForRow, mapImportHeaders, marginPercent, parseAmount, parseCsv, prepareImport, sameManufacturer, takeoffEntries } from "../app/lib/price-book.ts";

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
  const rows = parseCsv('\uFEFFPart,Desc\r\n"HID-20","Reader, ""Signo"" 20\nwall"\r\n\r\nX,Y');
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
  const original = item({ partNumber: "A1", manufacturer: "HID", model: "Signo 20", description: 'Reader, "wall"', unitCost: 210, unitSell: 315, laborHours: 1.5, takeoffDevice: "Wall Reader; Signo 20" });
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
  assert.equal(estimate.lines[0].ambiguous, true);
  assert.equal(estimate.lines[1].item.id, "b");
});

// ---------- Matching fixes ----------
const settings = { laborRate: null, defaultMarkupPercent: null };
const matchOne = (items, extra) => buildEstimate([row(extra)], items, settings).lines[0];

test("manufacturer names match loosely (Hanwha = Hanwha Vision, HID = HID Global)", () => {
  assert.ok(sameManufacturer("Hanwha", "Hanwha Vision"));
  assert.ok(sameManufacturer("HID Global", "hid"));
  assert.ok(sameManufacturer("Honeywell System Sensor", "System Sensor"));
  assert.ok(!sameManufacturer("Axis", "Bosch"));
  // The same model from Notifier and System Sensor is resolved by a loosely matching manufacturer.
  const items = [item({ id: "ss", manufacturer: "Honeywell System Sensor", model: "FSP-951", unitSell: 40 }), item({ id: "nf", manufacturer: "Notifier", model: "FSP-951", unitSell: 45 })];
  assert.equal(matchOne(items, { manufacturer: "System Sensor", model: "FSP-951" }).item.id, "ss");
});

test("duplicate copies of the same part use the priced, most recent one instead of dropping both", () => {
  const items = [
    item({ id: "adi-old", partNumber: "XNV-C8083R", manufacturer: "Hanwha", unitSell: 500, updatedAt: 1 }),
    item({ id: "blank", manufacturer: "Hanwha Vision", model: "XNV-C8083R", updatedAt: 9 }),
    item({ id: "adi-new", partNumber: "XNV-C8083R", manufacturer: "Hanwha", unitSell: 520, updatedAt: 5 }),
  ];
  const line = matchOne(items, { manufacturer: "Hanwha Vision", model: "XNV-C8083R" });
  assert.equal(line.item.id, "adi-new");
  assert.equal(line.unitSell, 520);
});

test("a part number inside a longer job model name matches", () => {
  const items = [item({ id: "duplex", partNumber: "5320-W", manufacturer: "Leviton", unitSell: 3 }), item({ id: "dmp", manufacturer: "DMP", model: "734", partNumber: "734N", unitSell: 90 })];
  const line = matchOne(items, { manufacturer: "Leviton", model: "5320-W 15A Duplex" });
  assert.equal(line.item.id, "duplex");
  assert.equal(line.matchedBy, "partial");
  assert.equal(matchOne(items, { manufacturer: "DMP", model: "734N Network Access Module" }).item.id, "dmp");
});

test("a kit of several priced parts is not priced as one of its components", () => {
  const items = [item({ id: "plate", partNumber: "CFP1WH", manufacturer: "Panduit", unitSell: 2 }), item({ id: "jack", partNumber: "CJ688TGWH", manufacturer: "Panduit", unitSell: 6 })];
  const line = matchOne(items, { manufacturer: "Panduit", model: "CFP1WH + CJ688TGWH" });
  assert.equal(line.item, null);
  assert.equal(line.ambiguous, true);
});

test("generic device pricing works whether or not a model was picked", () => {
  const items = [item({ id: "dome", description: "House dome", takeoffDevice: "Fixed Dome", unitSell: 400 })];
  assert.equal(matchOne(items, { device: "Fixed Dome", deviceNames: ["Fixed Dome", "Camera"] }).item.id, "dome");
  // Picking a model that is not in the price book changes the device name to "Camera" but still falls back to Fixed Dome.
  const line = matchOne(items, { device: "Camera", deviceNames: ["Fixed Dome", "Camera"], manufacturer: "Axis", model: "M3085-V" });
  assert.equal(line.item.id, "dome");
  assert.equal(line.matchedBy, "device");
});

test("job names saved on a part link descriptive models and win over other matches", () => {
  const items = [
    item({ id: "signo", partNumber: "20KNKS-00-000000", manufacturer: "HID", takeoffDevice: "Mullion Reader; Signo 20", unitSell: 250 }),
    item({ id: "other", manufacturer: "HID", model: "Signo 20", unitSell: 1, takeoffDevice: "" }),
  ];
  const line = matchOne(items, { manufacturer: "HID", model: "Signo 20" });
  assert.equal(line.item.id, "signo");
  assert.equal(line.matchedBy, "linked");
  assert.equal(matchOne(items, { device: "Mullion Reader" }).item.id, "signo");
});

test("takeoff entries are cleaned, de-duplicated, and linkable from a job row", () => {
  assert.deepEqual(takeoffEntries(" Fixed Dome ;; fixed-dome; Signo 20 "), ["Fixed Dome", "Signo 20"]);
  assert.equal(addTakeoffEntry("Fixed Dome", "Signo 20"), "Fixed Dome; Signo 20");
  assert.equal(addTakeoffEntry("Fixed Dome; Signo 20", "signo 20"), "Fixed Dome; Signo 20");
  assert.equal(cleanPriceBookItem({ partNumber: "A", takeoffDevice: "Wall Reader;  wall reader ; X" }).takeoffDevice, "Wall Reader; X");
  assert.equal(linkNameForRow(row({ model: "Signo 20" })), "Signo 20");
  assert.equal(linkNameForRow(row({ device: "Single Data Wall Plate (1-port)" })), "Single Data Wall Plate (1-port)");
});

test("loose part-number matching never crosses brands or matches on ratings", () => {
  const items = [
    item({ id: "lev", manufacturer: "Leviton", model: "5821-W 20A 250V NEMA 6-20R", unitSell: 12 }),
    item({ id: "spool", manufacturer: "CommScope", model: "CAT6 Cable 1000ft", unitSell: 300 }),
  ];
  assert.equal(matchOne(items, { manufacturer: "Hubbell", model: "HBL5461W 20A 250V NEMA 6-20R" }).item, null);
  assert.equal(matchOne(items, { manufacturer: "CommScope", model: "CAT6 Data Drop" }).item, null);
  assert.equal(matchOne(items, { manufacturer: "Leviton", model: "5821-W" }).item.id, "lev");
});
