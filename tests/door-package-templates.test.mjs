import assert from "node:assert/strict";
import test from "node:test";
import { templateDevice, instantiatePackageDevices } from "../app/lib/door-package-templates.ts";

test("templates preserve equipment and FOV without carrying project identity or progress", () => {
  const device = templateDevice({ typeId: "reader", subtypeId: "signo", manufacturer: "HID", model: "Signo 20", x: 15, y: -10, fovEnabled: true, fovAngle: 120, fovRange: 40, id: "original", label: "CR-99", doorPackageId: "old-door", installStatus: "TESTED", statusUpdatedBy: "other-user", photoUrl: "/private-photo" });
  assert.equal(device.model, "Signo 20");
  assert.equal(device.fovAngle, 120);
  for (const key of ["id", "label", "doorPackageId", "installStatus", "statusUpdatedBy", "photoUrl"]) assert.equal(key in device, false);
  const template = { id: "template", name: "Door", iconScale: 100, displayMode: "package", devices: [device, device] };
  const first = instantiatePackageDevices(template, "door1", {x:100,y:200}, [{label:"CR-01"}, {label:"CR-03"}], () => "CR");
  assert.deepEqual(first.map(d => d.label), ["CR-02", "CR-04"]);
  assert.equal(first[0].x, 115); assert.equal(first[0].y, 190);
  assert.equal(first[0].installStatus, "NOT_STARTED");
  assert.equal(first[0].doorPackageId, "door1");
  const second = instantiatePackageDevices(template, "door2", {x:200,y:300}, first, () => "CR");
  assert.equal(new Set([...first, ...second].map(d => d.id)).size, 4);
  second[0].model = "Changed";
  assert.equal(first[0].model, "Signo 20");
  assert.equal(template.devices[0].model, "Signo 20");
});
test("invalid devices are rejected and unsafe custom images are excluded", () => {
  assert.equal(templateDevice(null), null);
  assert.equal(templateDevice({typeId:"reader"}), null);
  const custom = templateDevice({ typeId:"custom", subtypeId:"custom-device", customPhoto:"javascript:alert(1)", x:NaN });
  assert.equal(custom.customPhoto, undefined);
  assert.equal(custom.x, 0);
});
