import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { CATALOG_MANUFACTURERS, FINISHES, NETWORK_CATALOG, RACK_CATALOG, findCatalogDevice, findCatalogRack, wordmark } from "../app/lib/network-catalog.ts";
import { CATEGORIES, RACK_KINDS, faceplate } from "../app/lib/network-design.ts";

test("catalog entries are unique, complete, and fit the rack", () => {
  const ids = new Set(), models = new Set();
  for (const item of NETWORK_CATALOG) {
    assert.ok(!ids.has(item.id), `duplicate id ${item.id}`); ids.add(item.id);
    const key = `${item.manufacturer}|${item.model}`.toLowerCase();
    assert.ok(!models.has(key), `duplicate model ${key}`); models.add(key);
    assert.ok(item.manufacturer && item.model && item.name, item.id);
    assert.ok(CATEGORIES.some(category => category.id === item.category), `${item.id} category`);
    assert.ok(Number.isInteger(item.heightU) && item.heightU >= 1 && item.heightU <= 4, `${item.id} height`);
    assert.ok(item.ports >= 0 && item.sfpPorts >= 0 && item.ports + item.sfpPorts <= 64, `${item.id} ports`);
    assert.ok(FINISHES[item.finish], `${item.id} finish`);
    assert.match(item.source, /^https:\/\//, `${item.id} source`);
    assert.equal(faceplate(item).ports.length, item.ports + item.sfpPorts, `${item.id} faceplate draws every port`);
  }
  assert.ok(CATALOG_MANUFACTURERS.length >= 8);
});

test("every photo the catalog references is bundled", () => {
  const photos = [...NETWORK_CATALOG, ...RACK_CATALOG].map(item => item.photo).filter(Boolean);
  assert.ok(photos.length >= 20, `expected the bundled photos to be used, got ${photos.length}`);
  for (const photo of photos) assert.ok(existsSync(new URL(`../public${photo}`, import.meta.url)), `missing ${photo}`);
});

test("racks have a real type and height", () => {
  assert.ok(RACK_CATALOG.length >= 6);
  for (const rack of RACK_CATALOG) {
    assert.ok(RACK_KINDS.some(kind => kind.id === rack.kind), rack.id);
    assert.ok(rack.heightU >= 6 && rack.heightU <= 52, rack.id);
  }
  assert.equal(findCatalogRack({ manufacturer: "tripp lite", model: "sr42ub" }).heightU, 42);
  assert.equal(findCatalogRack({ manufacturer: "", model: "" }), null);
});

test("devices match the catalog by manufacturer and model, ignoring case and punctuation", () => {
  assert.equal(findCatalogDevice({ manufacturer: "Ubiquiti", model: "usw pro 24 poe" }).poeBudgetWatts, 400);
  assert.equal(findCatalogDevice({ manufacturer: "", model: "CBS350-48FP-4G" }).ports, 48, "model alone is enough when no manufacturer is entered");
  assert.equal(findCatalogDevice({ manufacturer: "Netgear", model: "USW-Pro-24-PoE" }), null, "a different manufacturer does not match");
  assert.equal(findCatalogDevice({ manufacturer: "Ubiquiti", model: "" }), null);
});

test("wordmarks are short brand names", () => {
  assert.equal(wordmark("Ubiquiti"), "UniFi");
  assert.equal(wordmark("HPE Aruba Networking"), "aruba");
  assert.equal(wordmark("Some Long Manufacturer Name Inc"), "SOME LONG MANU");
  assert.equal(wordmark("  "), "");
});
