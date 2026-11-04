import test from "node:test";
import assert from "node:assert/strict";
import { backboneTotals, cleanDesign, findSlot, linkLabel, placementProblem, rackBillOfMaterials, rackSummary, removeFromDesign } from "../app/lib/network-design.ts";

const device = (id, positionU, extra = {}) => ({ id, rackId: "r1", name: id, category: "SWITCH", manufacturer: "", model: "", positionU, heightU: 1, face: "FRONT", fullDepth: false, ports: 0, powerWatts: 0, poeBudgetWatts: 0, weightLbs: 0, notes: "", ...extra });
const rack = { id: "r1", roomId: "m", name: "Rack A", kind: "FOUR_POST", heightU: 42, notes: "" };
const design = () => cleanDesign({
  floors: [{ id: "f2", name: "Level 2" }, { id: "f1", name: "Level 1" }],
  rooms: [{ id: "m", floorId: "f1", name: "MDF", kind: "MDF" }, { id: "i", floorId: "f2", name: "IDF-2", kind: "IDF" }],
  racks: [rack, { id: "r2", roomId: "i", name: "Rack B", kind: "WALL", heightU: 12 }],
  devices: [device("sw1", 40, { ports: 28, powerWatts: 60, poeBudgetWatts: 370, weightLbs: 9 }), device("pp1", 41, { category: "PATCH", ports: 24, heightU: 1 }), device("x", 1, { rackId: "r2" })],
  links: [{ id: "l1", fromRoomId: "m", toRoomId: "i", media: "SMF", strands: 12, cables: 2 }, { id: "l2", fromRoomId: "m", toRoomId: "i", media: "CAT6", cables: 4 }],
});

test("cleaning drops orphans, duplicates, self-links, and clamps values", () => {
  const cleaned = cleanDesign({
    floors: [{ id: "f", name: "" }, { id: "f", name: "dup" }, { id: "bad id!", name: "x" }],
    rooms: [{ id: "a", floorId: "f" }, { id: "b", floorId: "missing" }],
    racks: [{ id: "r", roomId: "a", heightU: 500 }, { id: "q", roomId: "b" }],
    devices: [{ id: "d", rackId: "r", positionU: -4, heightU: 99, face: "SIDEWAYS", ports: "12" }, { id: "e", rackId: "q" }],
    links: [{ id: "l", fromRoomId: "a", toRoomId: "a" }],
  });
  assert.deepEqual(cleaned.floors, [{ id: "f", name: "Floor" }]);
  assert.equal(cleaned.rooms.length, 1);
  assert.equal(cleaned.racks[0].heightU, 60);
  assert.equal(cleaned.devices.length, 1);
  assert.equal(cleaned.devices[0].positionU, 1);
  assert.equal(cleaned.devices[0].heightU, 20);
  assert.equal(cleaned.devices[0].face, "FRONT");
  assert.equal(cleaned.devices[0].ports, 12);
  assert.equal(cleaned.links.length, 0);
});

test("placement rejects overlaps and out-of-rack positions, respecting faces and full depth", () => {
  const devices = [device("a", 10, { heightU: 2 })];
  assert.match(placementProblem(rack, devices, { id: "b", positionU: 11, heightU: 1, face: "FRONT", fullDepth: false }), /Overlaps a at U10–U11/);
  assert.equal(placementProblem(rack, devices, { id: "b", positionU: 11, heightU: 1, face: "REAR", fullDepth: false }), null, "rear-mounted half-depth gear can share the U");
  assert.match(placementProblem(rack, devices, { id: "b", positionU: 11, heightU: 1, face: "REAR", fullDepth: true }), /Overlaps/, "full-depth gear blocks both faces");
  assert.match(placementProblem(rack, devices, { id: "b", positionU: 42, heightU: 2, face: "FRONT", fullDepth: false }), /U1 and U42/);
  assert.equal(placementProblem(rack, devices, { id: "a", positionU: 11, heightU: 2, face: "FRONT", fullDepth: false }), null, "a device does not collide with itself when moved");
});

test("findSlot stacks from the top and returns null when full", () => {
  assert.equal(findSlot(rack, [], 2), 41);
  assert.equal(findSlot(rack, [device("a", 41, { heightU: 2 })], 1), 40);
  assert.equal(findSlot({ heightU: 2 }, [device("a", 1, { heightU: 2 })], 1), null);
});

test("rack summary totals space, power, PoE, ports, and reports overlaps", () => {
  const summary = rackSummary(rack, design().devices);
  assert.equal(summary.usedU, 2);
  assert.equal(summary.freeU, 40);
  assert.equal(summary.powerWatts, 60);
  assert.equal(summary.poeBudgetWatts, 370);
  assert.equal(summary.patchPorts, 24);
  assert.equal(summary.switchPorts, 28);
  assert.deepEqual(summary.problems, []);
  assert.equal(rackSummary(rack, [device("a", 5), device("b", 5)]).problems.length, 1);
});

test("backbone labels and totals count strands per cable", () => {
  const { links } = design();
  assert.equal(linkLabel(links[0]), "2 × 12-strand Single-mode fiber");
  assert.equal(linkLabel(links[1]), "4 × Cat6 copper");
  const totals = backboneTotals(links);
  assert.deepEqual(totals.map(total => [total.media, total.cables, total.strands]), [["SMF", 2, 24], ["CAT6", 4, 0]]);
});

test("bill of materials groups equipment and racks", () => {
  const rows = rackBillOfMaterials(design());
  assert.ok(rows.some(row => row.name === "42U 4-post open rack" && row.quantity === 1));
  assert.ok(rows.some(row => row.name === "12U wall-mount rack"));
  assert.equal(rows.find(row => row.name === "sw1").quantity, 1);
});

test("removing a floor removes its rooms, racks, devices, and links", () => {
  const next = removeFromDesign(design(), { floorId: "f2" });
  assert.deepEqual(next.floors.map(floor => floor.id), ["f1"]);
  assert.deepEqual(next.racks.map(item => item.id), ["r1"]);
  assert.equal(next.devices.length, 2);
  assert.equal(next.links.length, 0);
});

test("stacking layout puts the first floor on top and routes riser runs between floors", async () => {
  const { stackingLayout } = await import("../app/lib/network-design.ts");
  const layout = stackingLayout(design());
  assert.deepEqual(layout.floors.map(floor => floor.name), ["Level 2", "Level 1"]);
  const mdf = layout.rooms.find(room => room.id === "m"), idf = layout.rooms.find(room => room.id === "i");
  assert.ok(idf.y < mdf.y, "Level 2 room is drawn above the Level 1 MDF");
  assert.equal(layout.links.length, 2);
  const [first, second] = layout.links;
  assert.notEqual(first.points[0][0], second.points[0][0], "parallel runs are offset");
  assert.equal(first.points[0][1], idf.y + idf.height, "riser leaves the bottom of the upper room");
  assert.equal(first.points.at(-1)[1], mdf.y, "and lands on the top of the lower room");
});

test("runs that skip a floor use a riser channel instead of crossing the room in between", async () => {
  const { stackingLayout, shortLinkLabel } = await import("../app/lib/network-design.ts");
  const layout = stackingLayout(cleanDesign({
    floors: [{ id: "f3", name: "3" }, { id: "f2", name: "2" }, { id: "f1", name: "1" }],
    rooms: [{ id: "a", floorId: "f3", kind: "IDF" }, { id: "b", floorId: "f2", kind: "IDF" }, { id: "m", floorId: "f1", kind: "MDF" }],
    links: [{ id: "l", fromRoomId: "m", toRoomId: "a", media: "SMF", strands: 12, cables: 2 }],
  }));
  const middle = layout.rooms.find(room => room.id === "b");
  const [link] = layout.links;
  for (let index = 1; index < link.points.length; index++) {
    const [[x1, y1], [x2, y2]] = [link.points[index - 1], link.points[index]];
    const crosses = Math.max(x1, x2) > middle.x && Math.min(x1, x2) < middle.x + middle.width && Math.max(y1, y2) > middle.y && Math.min(y1, y2) < middle.y + middle.height;
    assert.equal(crosses, false, `segment ${index} crosses the Level 2 room`);
  }
  assert.equal(link.label, "2×12 OS2");
  assert.equal(shortLinkLabel({ media: "CAT6A", cables: 4, strands: 0, label: "" }), "4×Cat6A");
  assert.equal(shortLinkLabel({ media: "COPPER_PAIR", cables: 1, strands: 25, label: "V1" }), "25pr V1");
});
