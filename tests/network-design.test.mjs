import test from "node:test";
import assert from "node:assert/strict";
import { autoPatch, backboneTotals, cleanDesign, cordList, estimateCordLength, faceplate, findSlot, linkLabel, patchAt, patchSchedule, placementProblem, prunePatches, rackBillOfMaterials, rackSummary, removeFromDesign } from "../app/lib/network-design.ts";

const device = (id, positionU, extra = {}) => ({ id, rackId: "r1", name: id, category: "SWITCH", manufacturer: "", model: "", positionU, heightU: 1, face: "FRONT", fullDepth: false, ports: 0, sfpPorts: 0, portLabels: {}, powerWatts: 0, poeBudgetWatts: 0, weightLbs: 0, notes: "", ...extra });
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

test("plans saved before SFP ports existed split 28-port switches into 24 + 4 SFP", () => {
  const cleaned = cleanDesign({ floors: [{ id: "f" }], rooms: [{ id: "r", floorId: "f" }], racks: [{ id: "k", roomId: "r" }], devices: [{ id: "s", rackId: "k", category: "SWITCH", ports: 28 }, { id: "t", rackId: "k", category: "SWITCH", ports: 28, sfpPorts: 0 }] });
  assert.deepEqual(cleaned.devices.map(item => [item.ports, item.sfpPorts]), [[24, 4], [28, 0]]);
});

const patchDesign = (patches = [], extra = {}) => cleanDesign({
  floors: [{ id: "f" }], rooms: [{ id: "r", floorId: "f" }], racks: [{ id: "k", roomId: "r", heightU: 42 }, { id: "k2", roomId: "r" }],
  devices: [
    device("pp", 42, { rackId: "k", category: "PATCH", ports: 24, portLabels: { p1: "D-101 Lobby", p99: "bogus" } }),
    device("sw", 40, { rackId: "k", category: "SWITCH", ports: 24, sfpPorts: 4 }),
    device("core", 39, { rackId: "k", category: "SWITCH", ports: 0, sfpPorts: 24 }),
    device("far", 42, { rackId: "k2", category: "SWITCH", ports: 24 }),
  ],
  patches, ...extra,
});

test("patches must use real, unused ports in the same rack", () => {
  const design = patchDesign([
    { id: "a", a: { deviceId: "pp", port: "p1" }, b: { deviceId: "sw", port: "p1" }, color: "BLUE" },
    { id: "b", a: { deviceId: "pp", port: "p1" }, b: { deviceId: "sw", port: "p2" } },
    { id: "c", a: { deviceId: "pp", port: "p30" }, b: { deviceId: "sw", port: "p3" } },
    { id: "d", a: { deviceId: "pp", port: "p2" }, b: { deviceId: "far", port: "p1" } },
    { id: "e", a: { deviceId: "sw", port: "s1" }, b: { deviceId: "core", port: "s1" }, color: "nope", lengthFt: "2" },
  ]);
  assert.deepEqual(design.patches.map(patch => patch.id), ["a", "e"]);
  assert.equal(design.patches[1].color, "BLUE");
  assert.equal(design.patches[1].lengthFt, 2);
  assert.deepEqual(design.devices.find(item => item.id === "pp").portLabels, { p1: "D-101 Lobby" });
  assert.equal(patchAt(design, { deviceId: "sw", port: "p1" }).id, "a");
});

test("auto-patch connects free ports in order and skips ones already used", () => {
  const start = patchDesign([{ id: "a", a: { deviceId: "pp", port: "p1" }, b: { deviceId: "sw", port: "p5" } }]);
  const { design, added } = autoPatch(start, "pp", "sw", "GREEN");
  assert.equal(added, 23);
  const pairs = design.patches.slice(1).map(patch => `${patch.a.port}>${patch.b.port}`);
  assert.equal(pairs[0], "p2>p1");
  assert.ok(!pairs.some(pair => pair.endsWith(">p5")));
  assert.equal(autoPatch(design, "pp", "sw").added, 0, "nothing left to patch");
  assert.equal(autoPatch(start, "sw", "core").added, 4, "switch SFP uplinks patch to core SFPs");
  assert.equal(autoPatch(start, "pp", "far").added, 0, "never across racks");
});

test("removing ports or devices prunes their patches", () => {
  const design = autoPatch(patchDesign(), "pp", "sw").design;
  const fewer = prunePatches({ ...design, devices: design.devices.map(item => item.id === "pp" ? { ...item, ports: 12 } : item) });
  assert.equal(fewer.patches.length, 12);
  assert.equal(removeFromDesign(design, { rackId: "k" }).patches.length, 0);
});

test("faceplates place every port inside the device, without overlaps", () => {
  for (const spec of [{ category: "PATCH", heightU: 1, ports: 24, sfpPorts: 0 }, { category: "PATCH", heightU: 2, ports: 48, sfpPorts: 0 }, { category: "SWITCH", heightU: 1, ports: 48, sfpPorts: 4 }, { category: "SWITCH", heightU: 1, ports: 0, sfpPorts: 24 }, { category: "FIBER", heightU: 1, ports: 24, sfpPorts: 0 }, { category: "ROUTER", heightU: 1, ports: 8, sfpPorts: 2 }, { category: "RECORDER", heightU: 2, ports: 4, sfpPorts: 0 }]) {
    const { ports } = faceplate(spec);
    assert.equal(ports.length, spec.ports + spec.sfpPorts, spec.category);
    for (const port of ports) assert.ok(port.x >= 0 && port.x + port.w <= 1000 && port.y >= 0 && port.y + port.h <= spec.heightU * 100, `${spec.category} ${port.port} inside`);
    for (let i = 0; i < ports.length; i++) for (let j = i + 1; j < ports.length; j++) {
      const [p, q] = [ports[i], ports[j]];
      assert.ok(p.x + p.w <= q.x || q.x + q.w <= p.x || p.y + p.h <= q.y || q.y + q.h <= p.y, `${spec.category} ${p.port}/${q.port} overlap`);
    }
  }
  const sw = faceplate({ category: "SWITCH", heightU: 1, ports: 24, sfpPorts: 0 }).ports;
  assert.ok(sw[1].y > sw[0].y && Math.abs(sw[1].x - sw[0].x) < 1, "switch port 2 sits under port 1");
});

test("cord lengths round up to stock sizes and grow with distance; schedule reads top-down", () => {
  const near = estimateCordLength({ heightU: 42 }, { device: { positionU: 42, heightU: 1, category: "PATCH", ports: 24, sfpPorts: 0 }, port: "p1" }, { device: { positionU: 41, heightU: 1, category: "SWITCH", ports: 24, sfpPorts: 0 }, port: "p1" });
  const far = estimateCordLength({ heightU: 42 }, { device: { positionU: 42, heightU: 1, category: "PATCH", ports: 24, sfpPorts: 0 }, port: "p1" }, { device: { positionU: 2, heightU: 1, category: "SWITCH", ports: 24, sfpPorts: 0 }, port: "p24" });
  assert.equal(near, 2);
  assert.ok(far > near && [1, 2, 3, 5, 7, 10, 14, 20, 25].includes(far));
  const design = patchDesign([{ id: "x", a: { deviceId: "sw", port: "p2" }, b: { deviceId: "pp", port: "p1" }, color: "RED" }, { id: "y", a: { deviceId: "sw", port: "s1" }, b: { deviceId: "core", port: "s1" }, lengthFt: 1 }]);
  const rows = patchSchedule(design);
  assert.equal(rows[0].from, "pp · Port 1");
  assert.equal(rows[0].fromLabel, "D-101 Lobby");
  assert.equal(rows[0].type, "Cat6 patch cord");
  assert.equal(rows[1].type, "SFP DAC cable");
  assert.equal(rows[1].lengthFt, 1);
  assert.equal(rows[1].estimated, false);
  assert.deepEqual(cordList(design).map(row => [row.type, row.quantity]), [["Cat6 patch cord", 1], ["SFP DAC cable", 1]]);
});

test("auto-patch matches media: fiber LC to SFP, never copper into SFP", () => {
  const design = cleanDesign({ floors: [{ id: "f" }], rooms: [{ id: "r", floorId: "f" }], racks: [{ id: "k", roomId: "r" }], devices: [
    device("lc", 42, { rackId: "k", category: "FIBER", ports: 12 }), device("core", 41, { rackId: "k", category: "SWITCH", ports: 0, sfpPorts: 8 }), device("pp", 40, { rackId: "k", category: "PATCH", ports: 24 }),
  ] });
  const fiber = autoPatch(design, "lc", "core");
  assert.equal(fiber.added, 8);
  assert.ok(fiber.design.patches.every(patch => patch.a.port.startsWith("p") && patch.b.port.startsWith("s")));
  assert.equal(autoPatch(design, "pp", "core").added, 0, "a copper panel cannot patch into SFP cages");
});

test("label ranges count up or down, keep prefixes and zero padding, and accept a bare end number", async () => {
  const { expandLabelRange } = await import("../app/lib/network-design.ts");
  assert.deepEqual(expandLabelRange("D-101", "D-104").labels, ["D-101", "D-102", "D-103", "D-104"]);
  assert.deepEqual(expandLabelRange("PP1-08", "11").labels, ["PP1-08", "PP1-09", "PP1-10", "PP1-11"]);
  assert.deepEqual(expandLabelRange("3", "1").labels, ["3", "2", "1"]);
  assert.deepEqual(expandLabelRange("Cam 1A", "Cam 1C").labels, ["Cam 1A", "Cam 1B", "Cam 1C"]);
  assert.deepEqual(expandLabelRange("D-1 (west)", "D-2 (west)").labels, ["D-1 (west)", "D-2 (west)"]);
  assert.ok("error" in expandLabelRange("D-101", "X-120"));
  assert.ok("error" in expandLabelRange("Lobby", "Hall"));
  assert.ok("error" in expandLabelRange("1", "99999"));
});

test("range labels fill panels top-down, continue to the next panel, and can skip labeled ports", async () => {
  const { expandLabelRange, fillPortLabels } = await import("../app/lib/network-design.ts");
  const base = cleanDesign({ floors: [{ id: "f" }], rooms: [{ id: "r", floorId: "f" }], racks: [{ id: "k", roomId: "r" }], devices: [
    device("pp2", 38, { rackId: "k", category: "PATCH", ports: 24 }), device("pp1", 42, { rackId: "k", category: "PATCH", ports: 24, portLabels: { p3: "keep" } }), device("sw", 41, { rackId: "k", ports: 24 }),
  ] });
  const labels = expandLabelRange("D-101", "D-130").labels;
  const all = fillPortLabels(base, labels, { startDeviceId: "pp1", startPort: 1, continueToNext: true, overwrite: true });
  const pp1 = all.design.devices.find(item => item.id === "pp1"), pp2 = all.design.devices.find(item => item.id === "pp2");
  assert.equal(all.applied, 30);
  assert.equal(pp1.portLabels.p1, "D-101");
  assert.equal(pp1.portLabels.p24, "D-124");
  assert.equal(pp2.portLabels.p1, "D-125");
  assert.equal(pp2.portLabels.p6, "D-130");
  assert.deepEqual(all.design.devices.find(item => item.id === "sw").portLabels, {}, "switches are not labeled");
  const skip = fillPortLabels(base, expandLabelRange("1", "4").labels, { startDeviceId: "pp1", startPort: 1, continueToNext: false, overwrite: false });
  assert.deepEqual(skip.design.devices.find(item => item.id === "pp1").portLabels, { p1: "1", p2: "2", p3: "keep", p4: "3", p5: "4" });
  const one = fillPortLabels(base, labels, { startDeviceId: "pp1", startPort: 20, continueToNext: false, overwrite: true });
  assert.equal(one.applied, 5);
  assert.equal(one.leftover, 25);
});

test("6-inch cords survive cleaning and print as inches", async () => {
  const { cordLength, CORD_CHOICES } = await import("../app/lib/network-design.ts");
  const design = patchDesign([{ id: "x", a: { deviceId: "sw", port: "p2" }, b: { deviceId: "pp", port: "p1" }, lengthFt: 0.5 }]);
  assert.equal(design.patches[0].lengthFt, 0.5);
  assert.equal(cordLength(0.5), "6 in");
  assert.equal(cordLength(3), "3 ft");
  assert.ok(CORD_CHOICES.includes(0.5));
  assert.equal(cordList(design)[0].lengthFt, 0.5);
});
