// Network rack elevations and building stacking (riser) plans for a project.
// Framework-free so the rules (U positions, overlaps, totals) are unit tested in Node.

export type RoomKind = "MDF" | "IDF" | "DEMARC" | "OTHER";
export type RackKind = "FOUR_POST" | "TWO_POST" | "WALL" | "CABINET";
export type Face = "FRONT" | "REAR";
export type DeviceCategory = "PATCH" | "FIBER" | "MANAGER" | "SWITCH" | "ROUTER" | "SERVER" | "RECORDER" | "POWER" | "UPS" | "SHELF" | "BLANK" | "OTHER";
export type BackboneMedia = "SMF" | "OM3" | "OM4" | "OM5" | "CAT6" | "CAT6A" | "COPPER_PAIR" | "COAX" | "OTHER";

export type Floor = { id: string; name: string };
export type Room = { id: string; floorId: string; name: string; kind: RoomKind; notes: string };
export type Rack = { id: string; roomId: string; name: string; kind: RackKind; heightU: number; notes: string };
export type RackDevice = {
  id: string;
  rackId: string;
  name: string;
  category: DeviceCategory;
  manufacturer: string;
  model: string;
  /** Lowest U the device occupies, counting from 1 at the bottom of the rack. */
  positionU: number;
  heightU: number;
  face: Face;
  /** Full-depth gear blocks the same U on the other face as well. */
  fullDepth: boolean;
  ports: number;
  powerWatts: number;
  poeBudgetWatts: number;
  weightLbs: number;
  notes: string;
};
export type BackboneLink = { id: string; fromRoomId: string; toRoomId: string; media: BackboneMedia; strands: number; cables: number; label: string; notes: string };
export type NetworkDesign = { version: 1; floors: Floor[]; rooms: Room[]; racks: Rack[]; devices: RackDevice[]; links: BackboneLink[] };

export const ROOM_KINDS: { id: RoomKind; label: string }[] = [{ id: "MDF", label: "MDF" }, { id: "IDF", label: "IDF" }, { id: "DEMARC", label: "Demarc / entrance" }, { id: "OTHER", label: "Other" }];
export const RACK_KINDS: { id: RackKind; label: string }[] = [{ id: "FOUR_POST", label: "4-post open rack" }, { id: "TWO_POST", label: "2-post relay rack" }, { id: "CABINET", label: "Enclosed cabinet" }, { id: "WALL", label: "Wall-mount rack" }];
export const RACK_HEIGHTS = [6, 9, 12, 15, 18, 22, 24, 27, 42, 45, 48, 52];
export const CATEGORIES: { id: DeviceCategory; label: string; color: string }[] = [
  { id: "PATCH", label: "Patch panel", color: "#2f80ed" },
  { id: "FIBER", label: "Fiber enclosure", color: "#f2994a" },
  { id: "MANAGER", label: "Cable manager", color: "#7b8794" },
  { id: "SWITCH", label: "Switch", color: "#27ae60" },
  { id: "ROUTER", label: "Router / firewall", color: "#9b51e0" },
  { id: "SERVER", label: "Server", color: "#56677a" },
  { id: "RECORDER", label: "NVR / recorder", color: "#2d9cdb" },
  { id: "POWER", label: "PDU", color: "#c0392b" },
  { id: "UPS", label: "UPS", color: "#b7791f" },
  { id: "SHELF", label: "Shelf", color: "#8a7e6b" },
  { id: "BLANK", label: "Blank panel", color: "#a0aab4" },
  { id: "OTHER", label: "Other", color: "#5e6c84" },
];
export const MEDIA: { id: BackboneMedia; label: string; unit: "strands" | "pairs" | "cables"; color: string }[] = [
  { id: "SMF", label: "Single-mode fiber (OS2)", unit: "strands", color: "#e2b93b" },
  { id: "OM3", label: "Multimode fiber OM3", unit: "strands", color: "#16a3b8" },
  { id: "OM4", label: "Multimode fiber OM4", unit: "strands", color: "#c13cc0" },
  { id: "OM5", label: "Multimode fiber OM5", unit: "strands", color: "#5cb85c" },
  { id: "CAT6", label: "Cat6 copper", unit: "cables", color: "#2f80ed" },
  { id: "CAT6A", label: "Cat6A copper", unit: "cables", color: "#1c4f9c" },
  { id: "COPPER_PAIR", label: "Multi-pair copper (voice)", unit: "pairs", color: "#8a5a2b" },
  { id: "COAX", label: "Coax", unit: "cables", color: "#555f6b" },
  { id: "OTHER", label: "Other", unit: "cables", color: "#7b8794" },
];

/** Common rack equipment. Manufacturer and model are left blank so they can be filled from the job's spec. */
export const RACK_LIBRARY: (Omit<RackDevice, "id" | "rackId" | "positionU" | "face" | "notes" | "manufacturer" | "model"> & { key: string })[] = [
  { key: "patch-24", name: "24-port Cat6 patch panel", category: "PATCH", heightU: 1, fullDepth: false, ports: 24, powerWatts: 0, poeBudgetWatts: 0, weightLbs: 3 },
  { key: "patch-48", name: "48-port Cat6 patch panel", category: "PATCH", heightU: 2, fullDepth: false, ports: 48, powerWatts: 0, poeBudgetWatts: 0, weightLbs: 6 },
  { key: "patch-24a", name: "24-port Cat6A patch panel", category: "PATCH", heightU: 1, fullDepth: false, ports: 24, powerWatts: 0, poeBudgetWatts: 0, weightLbs: 4 },
  { key: "fiber-1u", name: "Fiber enclosure, 1U", category: "FIBER", heightU: 1, fullDepth: false, ports: 24, powerWatts: 0, poeBudgetWatts: 0, weightLbs: 5 },
  { key: "fiber-2u", name: "Fiber enclosure, 2U", category: "FIBER", heightU: 2, fullDepth: false, ports: 48, powerWatts: 0, poeBudgetWatts: 0, weightLbs: 9 },
  { key: "mgr-1u", name: "Horizontal cable manager, 1U", category: "MANAGER", heightU: 1, fullDepth: false, ports: 0, powerWatts: 0, poeBudgetWatts: 0, weightLbs: 2 },
  { key: "mgr-2u", name: "Horizontal cable manager, 2U", category: "MANAGER", heightU: 2, fullDepth: false, ports: 0, powerWatts: 0, poeBudgetWatts: 0, weightLbs: 3 },
  { key: "sw-24-poe", name: "24-port PoE+ switch", category: "SWITCH", heightU: 1, fullDepth: false, ports: 28, powerWatts: 60, poeBudgetWatts: 370, weightLbs: 9 },
  { key: "sw-48-poe", name: "48-port PoE+ switch", category: "SWITCH", heightU: 1, fullDepth: false, ports: 52, powerWatts: 80, poeBudgetWatts: 740, weightLbs: 12 },
  { key: "sw-24", name: "24-port switch (no PoE)", category: "SWITCH", heightU: 1, fullDepth: false, ports: 28, powerWatts: 35, poeBudgetWatts: 0, weightLbs: 7 },
  { key: "sw-core", name: "Core / aggregation switch", category: "SWITCH", heightU: 1, fullDepth: true, ports: 28, powerWatts: 150, poeBudgetWatts: 0, weightLbs: 15 },
  { key: "fw", name: "Router / firewall", category: "ROUTER", heightU: 1, fullDepth: false, ports: 8, powerWatts: 40, poeBudgetWatts: 0, weightLbs: 8 },
  { key: "nvr-2u", name: "NVR / recorder, 2U", category: "RECORDER", heightU: 2, fullDepth: true, ports: 4, powerWatts: 250, poeBudgetWatts: 0, weightLbs: 35 },
  { key: "server-1u", name: "Server, 1U", category: "SERVER", heightU: 1, fullDepth: true, ports: 2, powerWatts: 300, poeBudgetWatts: 0, weightLbs: 30 },
  { key: "server-2u", name: "Server, 2U", category: "SERVER", heightU: 2, fullDepth: true, ports: 4, powerWatts: 450, poeBudgetWatts: 0, weightLbs: 45 },
  { key: "pdu-1u", name: "Rack PDU, 1U", category: "POWER", heightU: 1, fullDepth: false, ports: 0, powerWatts: 0, poeBudgetWatts: 0, weightLbs: 5 },
  { key: "ups-2u", name: "UPS, 2U (1500VA)", category: "UPS", heightU: 2, fullDepth: true, ports: 0, powerWatts: 0, poeBudgetWatts: 0, weightLbs: 60 },
  { key: "ups-3u", name: "UPS, 3U (3000VA)", category: "UPS", heightU: 3, fullDepth: true, ports: 0, powerWatts: 0, poeBudgetWatts: 0, weightLbs: 90 },
  { key: "shelf-1u", name: "Vented shelf, 1U", category: "SHELF", heightU: 1, fullDepth: false, ports: 0, powerWatts: 0, poeBudgetWatts: 0, weightLbs: 4 },
  { key: "shelf-2u", name: "Vented shelf, 2U", category: "SHELF", heightU: 2, fullDepth: false, ports: 0, powerWatts: 0, poeBudgetWatts: 0, weightLbs: 6 },
  { key: "blank-1u", name: "Blank panel, 1U", category: "BLANK", heightU: 1, fullDepth: false, ports: 0, powerWatts: 0, poeBudgetWatts: 0, weightLbs: 1 },
  { key: "blank-2u", name: "Blank panel, 2U", category: "BLANK", heightU: 2, fullDepth: false, ports: 0, powerWatts: 0, poeBudgetWatts: 0, weightLbs: 1 },
];

const MAX_ITEMS = 2000;
const text = (value: unknown, max: number) => typeof value === "string" ? value.trim().replace(/[ \t]+/g, " ").slice(0, max) : "";
const notes = (value: unknown) => typeof value === "string" ? value.replace(/\r\n?/g, "\n").slice(0, 2000) : "";
const integer = (value: unknown, min: number, max: number, fallback: number) => { const number = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : NaN; return Number.isFinite(number) ? Math.min(max, Math.max(min, Math.round(number))) : fallback; };
const decimal = (value: unknown, max: number) => { const number = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : NaN; return Number.isFinite(number) ? Math.min(max, Math.max(0, Math.round(number * 10) / 10)) : 0; };
const oneOf = <T extends string>(value: unknown, options: readonly { id: T }[], fallback: T): T => options.some(option => option.id === value) ? value as T : fallback;
const id = (value: unknown) => typeof value === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(value) ? value : null;
const records = (value: unknown) => (Array.isArray(value) ? value : []).slice(0, MAX_ITEMS).filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object");
export const newId = () => typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : Math.random().toString(36).slice(2);

export const emptyDesign = (): NetworkDesign => ({ version: 1, floors: [], rooms: [], racks: [], devices: [], links: [] });

/** Sanitizes untrusted design JSON and drops anything that points at a missing parent. */
export function cleanDesign(raw: unknown): NetworkDesign {
  const input = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
  const unique = <T extends { id: string }>(items: (T | null)[]) => { const seen = new Set<string>(); return items.filter((item): item is T => Boolean(item) && !seen.has(item!.id) && Boolean(seen.add(item!.id))); };
  const floors = unique(records(input.floors).map(item => { const floorId = id(item.id); return floorId ? { id: floorId, name: text(item.name, 60) || "Floor" } : null; }));
  const floorIds = new Set(floors.map(floor => floor.id));
  const rooms = unique(records(input.rooms).map(item => { const roomId = id(item.id), floorId = id(item.floorId); return roomId && floorId && floorIds.has(floorId) ? { id: roomId, floorId, name: text(item.name, 60) || "Room", kind: oneOf(item.kind, ROOM_KINDS, "IDF"), notes: notes(item.notes) } : null; }));
  const roomIds = new Set(rooms.map(room => room.id));
  const racks = unique(records(input.racks).map(item => { const rackId = id(item.id), roomId = id(item.roomId); return rackId && roomId && roomIds.has(roomId) ? { id: rackId, roomId, name: text(item.name, 60) || "Rack", kind: oneOf(item.kind, RACK_KINDS, "FOUR_POST"), heightU: integer(item.heightU, 1, 60, 42), notes: notes(item.notes) } : null; }));
  const rackHeights = new Map(racks.map(rack => [rack.id, rack.heightU]));
  const devices = unique(records(input.devices).map(item => {
    const deviceId = id(item.id), rackId = id(item.rackId);
    if (!deviceId || !rackId || !rackHeights.has(rackId)) return null;
    const heightU = integer(item.heightU, 1, 20, 1);
    return {
      id: deviceId, rackId, name: text(item.name, 80) || "Device", category: oneOf(item.category, CATEGORIES, "OTHER"), manufacturer: text(item.manufacturer, 80), model: text(item.model, 120),
      positionU: integer(item.positionU, 1, 60, 1), heightU, face: item.face === "REAR" ? "REAR" as const : "FRONT" as const, fullDepth: item.fullDepth === true,
      ports: integer(item.ports, 0, 1000, 0), powerWatts: decimal(item.powerWatts, 100_000), poeBudgetWatts: decimal(item.poeBudgetWatts, 100_000), weightLbs: decimal(item.weightLbs, 10_000), notes: notes(item.notes),
    };
  }));
  const links = unique(records(input.links).map(item => {
    const linkId = id(item.id), fromRoomId = id(item.fromRoomId), toRoomId = id(item.toRoomId);
    if (!linkId || !fromRoomId || !toRoomId || fromRoomId === toRoomId || !roomIds.has(fromRoomId) || !roomIds.has(toRoomId)) return null;
    return { id: linkId, fromRoomId, toRoomId, media: oneOf(item.media, MEDIA, "OM4"), strands: integer(item.strands, 0, 10_000, 0), cables: integer(item.cables, 1, 1000, 1), label: text(item.label, 80), notes: notes(item.notes) };
  }));
  return { version: 1, floors, rooms, racks, devices, links };
}

// ---------- Rack rules ----------

/** The U numbers a device occupies, bottom to top. */
export const occupiedUnits = (device: Pick<RackDevice, "positionU" | "heightU">) => Array.from({ length: device.heightU }, (_, index) => device.positionU + index);

const blocks = (device: Pick<RackDevice, "face" | "fullDepth">, face: Face) => device.face === face || device.fullDepth;

/** True when the device would overlap another device or fall outside the rack. */
export function placementProblem(rack: Pick<Rack, "heightU">, devices: RackDevice[], candidate: Pick<RackDevice, "id" | "positionU" | "heightU" | "face" | "fullDepth">): string | null {
  if (candidate.positionU < 1 || candidate.positionU + candidate.heightU - 1 > rack.heightU) return `Must fit between U1 and U${rack.heightU}.`;
  const units = new Set(occupiedUnits(candidate));
  const faces: Face[] = candidate.fullDepth ? ["FRONT", "REAR"] : [candidate.face];
  const clash = devices.find(other => other.id !== candidate.id && faces.some(face => blocks(other, face)) && occupiedUnits(other).some(unit => units.has(unit)));
  return clash ? `Overlaps ${clash.name} at U${clash.positionU}${clash.heightU > 1 ? `–U${clash.positionU + clash.heightU - 1}` : ""}.` : null;
}

/** Highest free position for a device, so new gear stacks down from the top like a typical install. */
export function findSlot(rack: Pick<Rack, "heightU">, devices: RackDevice[], heightU: number, face: Face = "FRONT", fullDepth = false): number | null {
  for (let position = rack.heightU - heightU + 1; position >= 1; position--) {
    if (!placementProblem(rack, devices, { id: "__new__", positionU: position, heightU, face, fullDepth })) return position;
  }
  return null;
}

export type RackSummary = { usedU: number; freeU: number; percentUsed: number; powerWatts: number; poeBudgetWatts: number; weightLbs: number; patchPorts: number; switchPorts: number; problems: string[] };

export function rackSummary(rack: Rack, allDevices: RackDevice[]): RackSummary {
  const devices = allDevices.filter(device => device.rackId === rack.id);
  const used = new Set<number>();
  for (const device of devices) for (const unit of occupiedUnits(device)) if (unit <= rack.heightU) used.add(unit);
  const problems: string[] = [];
  devices.forEach((device, index) => {
    const problem = placementProblem(rack, devices.slice(0, index), device);
    if (problem) problems.push(`${device.name}: ${problem}`);
  });
  const sum = (pick: (device: RackDevice) => number) => Math.round(devices.reduce((total, device) => total + pick(device), 0) * 10) / 10;
  const patchPorts = sum(device => device.category === "PATCH" ? device.ports : 0);
  const switchPorts = sum(device => device.category === "SWITCH" ? device.ports : 0);
  return { usedU: used.size, freeU: rack.heightU - used.size, percentUsed: Math.round(used.size / rack.heightU * 100), powerWatts: sum(device => device.powerWatts), poeBudgetWatts: sum(device => device.poeBudgetWatts), weightLbs: sum(device => device.weightLbs), patchPorts, switchPorts, problems };
}

// ---------- Stacking plan ----------

export const roomLabel = (room: Pick<Room, "name" | "kind">) => room.kind === "OTHER" || room.name.toUpperCase().startsWith(room.kind) ? room.name : `${room.name} (${room.kind})`;

export function linkLabel(link: BackboneLink) {
  const media = MEDIA.find(item => item.id === link.media)!;
  const size = media.unit === "strands" ? `${link.strands}-strand ` : media.unit === "pairs" ? `${link.strands}-pair ` : "";
  return `${link.cables > 1 ? `${link.cables} × ` : ""}${size}${media.label.replace(/ \(.*\)$/, "")}${link.label ? ` · ${link.label}` : ""}`;
}

/** Backbone totals by media, e.g. total single-mode strands leaving the MDF. */
export function backboneTotals(links: BackboneLink[]) {
  return MEDIA.map(media => {
    const matching = links.filter(link => link.media === media.id);
    return { media: media.id, label: media.label, unit: media.unit, runs: matching.length, cables: matching.reduce((sum, link) => sum + link.cables, 0), strands: media.unit === "cables" ? 0 : matching.reduce((sum, link) => sum + link.strands * link.cables, 0) };
  }).filter(total => total.runs > 0);
}

/** Rack equipment grouped for a bill of materials. */
export function rackBillOfMaterials(design: NetworkDesign) {
  const rows = new Map<string, { name: string; category: DeviceCategory; manufacturer: string; model: string; quantity: number }>();
  for (const device of design.devices) {
    const key = [device.category, device.manufacturer.toLowerCase(), device.model.toLowerCase(), device.model ? "" : device.name.toLowerCase()].join("|");
    const row = rows.get(key);
    if (row) row.quantity += 1;
    else rows.set(key, { name: device.name, category: device.category, manufacturer: device.manufacturer, model: device.model, quantity: 1 });
  }
  for (const rack of design.racks) {
    const kind = RACK_KINDS.find(item => item.id === rack.kind)!.label;
    const key = `RACK|${rack.kind}|${rack.heightU}`;
    const row = rows.get(key);
    if (row) row.quantity += 1;
    else rows.set(key, { name: `${rack.heightU}U ${kind.toLowerCase()}`, category: "OTHER", manufacturer: "", model: "", quantity: 1 });
  }
  return [...rows.values()].sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
}

/** Removes a floor, room, or rack together with everything that belongs to it. */
export function removeFromDesign(design: NetworkDesign, target: { floorId?: string; roomId?: string; rackId?: string }): NetworkDesign {
  const floorIds = new Set(target.floorId ? [target.floorId] : []);
  const roomIds = new Set(design.rooms.filter(room => room.id === target.roomId || floorIds.has(room.floorId)).map(room => room.id));
  const rackIds = new Set(design.racks.filter(rack => rack.id === target.rackId || roomIds.has(rack.roomId)).map(rack => rack.id));
  return {
    ...design,
    floors: design.floors.filter(floor => !floorIds.has(floor.id)),
    rooms: design.rooms.filter(room => !roomIds.has(room.id)),
    racks: design.racks.filter(rack => !rackIds.has(rack.id)),
    devices: design.devices.filter(device => !rackIds.has(device.rackId)),
    links: design.links.filter(link => !roomIds.has(link.fromRoomId) && !roomIds.has(link.toRoomId)),
  };
}

// ---------- Stacking plan layout (shared by the on-screen diagram and the PDF) ----------

export type StackingLayout = {
  width: number;
  height: number;
  floors: { id: string; name: string; y: number; height: number }[];
  rooms: { id: string; label: string; kind: RoomKind; racks: number; x: number; y: number; width: number; height: number }[];
  links: { id: string; color: string; label: string; points: [number, number][]; labelAt: [number, number] }[];
};

const LABEL_WIDTH = 130, ROOM_WIDTH = 150, ROOM_HEIGHT = 54, ROOM_GAP = 70, FLOOR_HEIGHT = 150, PADDING = 24, CLEARANCE = 18;

/** Short tag drawn on the diagram, e.g. "2×12 OS2" or "4× Cat6A". The full description stays in the runs table. */
export function shortLinkLabel(link: BackboneLink) {
  const short: Record<BackboneMedia, string> = { SMF: "OS2", OM3: "OM3", OM4: "OM4", OM5: "OM5", CAT6: "Cat6", CAT6A: "Cat6A", COPPER_PAIR: "pr", COAX: "Coax", OTHER: "Other" };
  const media = MEDIA.find(item => item.id === link.media)!;
  const count = link.cables > 1 ? `${link.cables}×` : "";
  const body = media.unit === "strands" ? `${link.strands} ${short[link.media]}` : media.unit === "pairs" ? `${link.strands}${short[link.media]}` : `${count ? "" : "1× "}${short[link.media]}`;
  return `${count}${body}${link.label ? ` ${link.label}` : ""}`.trim();
}

/** Floors are drawn in list order (top of the list = top of the building). Runs between adjacent floors drop straight down;
 * runs that skip floors use a riser channel beside the rooms so they never cross another room. */
export function stackingLayout(design: NetworkDesign): StackingLayout {
  const perFloor = design.floors.map(floor => design.rooms.filter(room => room.floorId === floor.id));
  const columns = Math.max(1, ...perFloor.map(rooms => rooms.length));
  const width = LABEL_WIDTH + PADDING * 2 + columns * ROOM_WIDTH + columns * ROOM_GAP;
  const floors = design.floors.map((floor, index) => ({ id: floor.id, name: floor.name, y: PADDING + index * FLOOR_HEIGHT, height: FLOOR_HEIGHT }));
  const floorIndex = new Map(design.floors.map((floor, index) => [floor.id, index]));
  const rooms = perFloor.flatMap((list, index) => list.map((room, column) => ({
    id: room.id, label: roomLabel(room), kind: room.kind, racks: design.racks.filter(rack => rack.roomId === room.id).length,
    x: LABEL_WIDTH + PADDING + column * (ROOM_WIDTH + ROOM_GAP), y: floors[index].y + (FLOOR_HEIGHT - ROOM_HEIGHT) / 2, width: ROOM_WIDTH, height: ROOM_HEIGHT,
  })));
  const box = new Map(rooms.map(room => [room.id, room]));
  const roomFloor = new Map(design.rooms.map(room => [room.id, floorIndex.get(room.floorId) ?? 0]));
  // Spread several runs between the same pair of rooms so they do not draw on top of each other.
  const pairCount = new Map<string, number>(), pairIndex = new Map<string, number>();
  const pairKey = (link: BackboneLink) => [link.fromRoomId, link.toRoomId].sort().join("|");
  for (const link of design.links) pairCount.set(pairKey(link), (pairCount.get(pairKey(link)) ?? 0) + 1);
  let channel = 0;
  const links = design.links.flatMap(link => {
    const from = box.get(link.fromRoomId), to = box.get(link.toRoomId);
    if (!from || !to) return [];
    const key = pairKey(link), index = pairIndex.get(key) ?? 0, count = pairCount.get(key) ?? 1;
    pairIndex.set(key, index + 1);
    const step = index - (count - 1) / 2, offset = step * 14;
    const color = MEDIA.find(item => item.id === link.media)!.color;
    let points: [number, number][], labelAt: [number, number];
    const span = Math.abs((roomFloor.get(link.fromRoomId) ?? 0) - (roomFloor.get(link.toRoomId) ?? 0));
    if (span === 0) {
      const [left, right] = from.x < to.x ? [from, to] : [to, from];
      const y = left.y + left.height / 2 + offset;
      points = [[left.x + left.width, y], [right.x, y]];
      labelAt = [(left.x + left.width + right.x) / 2 - 20, y - 4];
    } else {
      const [upper, lower] = from.y < to.y ? [from, to] : [to, from];
      const x1 = upper.x + upper.width / 2 + offset, x2 = lower.x + lower.width / 2 + offset;
      if (span === 1) {
        const midY = (upper.y + upper.height + lower.y) / 2;
        points = x1 === x2 ? [[x1, upper.y + upper.height], [x2, lower.y]] : [[x1, upper.y + upper.height], [x1, midY], [x2, midY], [x2, lower.y]];
        labelAt = [Math.max(x1, x2) + 6, midY + step * 13];
      } else {
        // Riser channel in the gap to the right of the rooms, one lane per long run.
        const lane = channel++;
        const x = Math.max(upper.x, lower.x) + ROOM_WIDTH + 14 + (lane % 4) * 12;
        const top = upper.y + upper.height + CLEARANCE + offset / 2, bottom = lower.y - CLEARANCE - offset / 2;
        points = [[x1, upper.y + upper.height], [x1, top], [x, top], [x, bottom], [x2, bottom], [x2, lower.y]];
        labelAt = [x + 6, (top + bottom) / 2 + step * 13];
      }
    }
    return [{ id: link.id, color, label: shortLinkLabel(link), points, labelAt }];
  });
  return { width, height: PADDING * 2 + Math.max(1, design.floors.length) * FLOOR_HEIGHT, floors, rooms, links };
}
