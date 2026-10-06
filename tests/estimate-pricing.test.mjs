import test from "node:test";
import assert from "node:assert/strict";
import { buildEstimate, cleanPriceBookItem } from "../app/lib/price-book.ts";
import { newPriceBookItemForRow, parsePriceInput } from "../app/lib/estimate-pricing.ts";

const settings = { laborRate: null, defaultMarkupPercent: null };
const stored = (raw, id) => ({ id, updatedAt: 1, ...cleanPriceBookItem(raw) });
const row = (extra) => ({ key: "r", system: "Access", device: "Request to Exit", manufacturer: "Not specified", model: "Not specified", count: 2, ...extra });

test("typed prices accept money formatting and reject junk", () => {
  assert.equal(parsePriceInput("$1,250.50"), 1250.5);
  assert.equal(parsePriceInput("85"), 85);
  assert.equal(parsePriceInput(""), null);
  assert.equal(parsePriceInput("abc"), null);
  assert.equal(parsePriceInput("-5"), null);
});

test("a price typed for a model part is saved so this and future jobs pick it up", () => {
  const ds160 = row({ device: "Request to Exit", deviceNames: ["PIR REX", "Request to Exit"], manufacturer: "Bosch", model: "DS160" });
  const created = stored(newPriceBookItemForRow(ds160, 89), "new");
  assert.equal(created.model, "DS160");
  assert.equal(created.manufacturer, "Bosch");
  assert.equal(created.category, "Access");
  const line = buildEstimate([ds160], [created], settings).lines[0];
  assert.equal(line.item.id, "new");
  assert.equal(line.unitSell, 89);
  assert.equal(line.extSell, 178);
  // A later job with the same model finds the saved price.
  assert.equal(buildEstimate([row({ key: "x", manufacturer: "Bosch", model: "DS160", count: 1 })], [created], settings).lines[0].unitSell, 89);
});

test("a price typed for a generic device prices that device on future jobs", () => {
  const plate = row({ system: "Network", device: "Single Data Wall Plate (1-port)", deviceNames: ["Single Data Wall Plate (1-port)", "Wall Plate"] });
  const created = stored(newPriceBookItemForRow(plate, 4.5), "plate");
  assert.equal(created.model, "");
  assert.equal(created.takeoffDevice, "Single Data Wall Plate (1-port)");
  assert.equal(buildEstimate([plate], [created], settings).lines[0].unitSell, 4.5);
});

test("a price added while several parts matched resolves the line to the new part", () => {
  const items = [stored({ manufacturer: "A", model: "100", unitSell: 1 }, "a"), stored({ manufacturer: "B", model: "100", unitSell: 2 }, "b")];
  const line = row({ model: "100" });
  assert.equal(buildEstimate([line], items, settings).lines[0].ambiguous, true);
  const created = stored(newPriceBookItemForRow(line, 7), "new");
  assert.equal(buildEstimate([line], [...items, created], settings).lines[0].item.id, "new");
});

test("custom systems land in the Other category", () => {
  assert.equal(newPriceBookItemForRow(row({ system: "Custom" }), 1).category, "Other");
});
