// Network rack elevations and building stacking (riser) plans for a project.
// Framework-free so the rules (U positions, overlaps, totals) are unit tested in Node.

export type RoomKind = "MDF" | "IDF" | "DEMARC" | "OTHER";
export type RackKind = "FOUR_POST" | "TWO_POST" | "WALL" | "CABINET";
export type Face = "FRONT" | "REAR";
export type DeviceCategory = "PATCH" | "FIBER" | "MANAGER" | "SWITCH" | "ROUTER" | "SERVER" | "RECORDER" | "POWER" | "UPS" | "SHELF" | "BLANK" | "OTHER";
export type BackboneMedia = "SMF" | "OM3" | "OM4" | "OM5" | "CAT6" | "CAT6A" | "COPPER_PAIR" | "COAX" | "OTHER";

export type Floor = { id: string; name: string };
export type Room = { id: string; floorId: string; name: string; kind: RoomKind; notes: string };
export type Rack = { id: string; roomId: string; name: string; kind: RackKind; heightU: number; notes: string; manufacturer: string; model: string };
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
  /** Front ports: RJ45 jacks, or LC adapters on a fiber enclosure. Numbered 1..ports. */
  ports: number;
  /** SFP/SFP+ uplink cages, numbered separately (S1..). */
  sfpPorts: number;
  /** Optional names for ports, e.g. { "p1": "D-101 Lobby camera" }. */
  portLabels: Record<string, string>;
  powerWatts: number;
  poeBudgetWatts: number;
  weightLbs: number;
  notes: string;
};
export type BackboneLink = { id: string; fromRoomId: string; toRoomId: string; media: BackboneMedia; strands: number; cables: number; label: string; notes: string };
/** A port on a device: "p12" is front port 12, "s2" is SFP cage 2. */
export type PortRef = { deviceId: string; port: string };
export type PatchColor = "BLUE" | "WHITE" | "GRAY" | "BLACK" | "YELLOW" | "GREEN" | "RED" | "ORANGE" | "PURPLE" | "AQUA";
/** A patch cord between two ports in the same rack. lengthFt null means "estimate from the rack layout". */
export type Patch = { id: string; a: PortRef; b: PortRef; color: PatchColor; lengthFt: number | null; label: string };
export type NetworkDesign = { version: 1; floors: Floor[]; rooms: Room[]; racks: Rack[]; devices: RackDevice[]; links: BackboneLink[]; patches: Patch[] };

export const PATCH_COLORS: { id: PatchColor; label: string; hex: string }[] = [
  { id: "BLUE", label: "Blue", hex: "#2f80ed" }, { id: "WHITE", label: "White", hex: "#f4f6f8" }, { id: "GRAY", label: "Gray", hex: "#8f9aa6" }, { id: "BLACK", label: "Black", hex: "#22272e" },
  { id: "YELLOW", label: "Yellow", hex: "#f2c94c" }, { id: "GREEN", label: "Green", hex: "#27ae60" }, { id: "RED", label: "Red", hex: "#eb5757" }, { id: "ORANGE", label: "Orange", hex: "#f2994a" },
  { id: "PURPLE", label: "Purple", hex: "#9b51e0" }, { id: "AQUA", label: "Aqua (fiber)", hex: "#2ec4c4" },
];
/** Stock patch cord lengths in feet; estimates round up to the next one. */
export const CORD_LENGTHS = [1, 2, 3, 5, 7, 10, 14, 20, 25];
/** Lengths a cord can be set to by hand, including 6" (0.5 ft) jumpers for a panel stacked right on a switch. */
export const CORD_CHOICES = [0.5, ...CORD_LENGTHS];
/** "6 in" for a 6" cord, "3 ft" otherwise. */
export const cordLength = (feet: number) => feet < 1 ? `${Math.round(feet * 12)} in` : `${feet} ft`;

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
export type LibraryItem = Omit<RackDevice, "id" | "rackId" | "positionU" | "face" | "notes" | "manufacturer" | "model" | "portLabels"> & { key: string; group: string; manufacturer?: string; model?: string };
export const RACK_LIBRARY: LibraryItem[] = [
  { group: "Generic", key: "patch-24", name: "24-port Cat6 patch panel", category: "PATCH", heightU: 1, fullDepth: false, ports: 24, sfpPorts: 0, powerWatts: 0, poeBudgetWatts: 0, weightLbs: 3 },
  { group: "Generic", key: "patch-48", name: "48-port Cat6 patch panel", category: "PATCH", heightU: 2, fullDepth: false, ports: 48, sfpPorts: 0, powerWatts: 0, poeBudgetWatts: 0, weightLbs: 6 },
  { group: "Generic", key: "patch-24a", name: "24-port Cat6A patch panel", category: "PATCH", heightU: 1, fullDepth: false, ports: 24, sfpPorts: 0, powerWatts: 0, poeBudgetWatts: 0, weightLbs: 4 },
  { group: "Generic", key: "fiber-1u", name: "Fiber enclosure, 1U", category: "FIBER", heightU: 1, fullDepth: false, ports: 24, sfpPorts: 0, powerWatts: 0, poeBudgetWatts: 0, weightLbs: 5 },
  { group: "Generic", key: "fiber-2u", name: "Fiber enclosure, 2U", category: "FIBER", heightU: 2, fullDepth: false, ports: 48, sfpPorts: 0, powerWatts: 0, poeBudgetWatts: 0, weightLbs: 9 },
  { group: "Generic", key: "mgr-1u", name: "Horizontal cable manager, 1U", category: "MANAGER", heightU: 1, fullDepth: false, ports: 0, sfpPorts: 0, powerWatts: 0, poeBudgetWatts: 0, weightLbs: 2 },
  { group: "Generic", key: "mgr-2u", name: "Horizontal cable manager, 2U", category: "MANAGER", heightU: 2, fullDepth: false, ports: 0, sfpPorts: 0, powerWatts: 0, poeBudgetWatts: 0, weightLbs: 3 },
  { group: "Generic", key: "sw-24-poe", name: "24-port PoE+ switch", category: "SWITCH", heightU: 1, fullDepth: false, ports: 24, sfpPorts: 4, powerWatts: 60, poeBudgetWatts: 370, weightLbs: 9 },
  { group: "Generic", key: "sw-48-poe", name: "48-port PoE+ switch", category: "SWITCH", heightU: 1, fullDepth: false, ports: 48, sfpPorts: 4, powerWatts: 80, poeBudgetWatts: 740, weightLbs: 12 },
  { group: "Generic", key: "sw-24", name: "24-port switch (no PoE)", category: "SWITCH", heightU: 1, fullDepth: false, ports: 24, sfpPorts: 4, powerWatts: 35, poeBudgetWatts: 0, weightLbs: 7 },
  { group: "Generic", key: "sw-core", name: "Core / aggregation switch (24× SFP+)", category: "SWITCH", heightU: 1, fullDepth: true, ports: 0, sfpPorts: 24, powerWatts: 150, poeBudgetWatts: 0, weightLbs: 15 },
  { group: "Generic", key: "fw", name: "Router / firewall", category: "ROUTER", heightU: 1, fullDepth: false, ports: 8, sfpPorts: 2, powerWatts: 40, poeBudgetWatts: 0, weightLbs: 8 },
  { group: "Generic", key: "nvr-2u", name: "NVR / recorder, 2U", category: "RECORDER", heightU: 2, fullDepth: true, ports: 4, sfpPorts: 0, powerWatts: 250, poeBudgetWatts: 0, weightLbs: 35 },
  { group: "Generic", key: "server-1u", name: "Server, 1U", category: "SERVER", heightU: 1, fullDepth: true, ports: 2, sfpPorts: 0, powerWatts: 300, poeBudgetWatts: 0, weightLbs: 30 },
  { group: "Generic", key: "server-2u", name: "Server, 2U", category: "SERVER", heightU: 2, fullDepth: true, ports: 4, sfpPorts: 0, powerWatts: 450, poeBudgetWatts: 0, weightLbs: 45 },
  { group: "Generic", key: "pdu-1u", name: "Rack PDU, 1U", category: "POWER", heightU: 1, fullDepth: false, ports: 0, sfpPorts: 0, powerWatts: 0, poeBudgetWatts: 0, weightLbs: 5 },
  { group: "Generic", key: "ups-2u", name: "UPS, 2U (1500VA)", category: "UPS", heightU: 2, fullDepth: true, ports: 0, sfpPorts: 0, powerWatts: 0, poeBudgetWatts: 0, weightLbs: 60 },
  { group: "Generic", key: "ups-3u", name: "UPS, 3U (3000VA)", category: "UPS", heightU: 3, fullDepth: true, ports: 0, sfpPorts: 0, powerWatts: 0, poeBudgetWatts: 0, weightLbs: 90 },
  { group: "Generic", key: "shelf-1u", name: "Vented shelf, 1U", category: "SHELF", heightU: 1, fullDepth: false, ports: 0, sfpPorts: 0, powerWatts: 0, poeBudgetWatts: 0, weightLbs: 4 },
  { group: "Generic", key: "shelf-2u", name: "Vented shelf, 2U", category: "SHELF", heightU: 2, fullDepth: false, ports: 0, sfpPorts: 0, powerWatts: 0, poeBudgetWatts: 0, weightLbs: 6 },
  { group: "Generic", key: "blank-1u", name: "Blank panel, 1U", category: "BLANK", heightU: 1, fullDepth: false, ports: 0, sfpPorts: 0, powerWatts: 0, poeBudgetWatts: 0, weightLbs: 1 },
  { group: "Generic", key: "blank-2u", name: "Blank panel, 2U", category: "BLANK", heightU: 2, fullDepth: false, ports: 0, sfpPorts: 0, powerWatts: 0, poeBudgetWatts: 0, weightLbs: 1 },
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

export const emptyDesign = (): NetworkDesign => ({ version: 1, floors: [], rooms: [], racks: [], devices: [], links: [], patches: [] });

/** Sanitizes untrusted design JSON and drops anything that points at a missing parent. */
export function cleanDesign(raw: unknown): NetworkDesign {
  const input = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
  const unique = <T extends { id: string }>(items: (T | null)[]) => { const seen = new Set<string>(); return items.filter((item): item is T => Boolean(item) && !seen.has(item!.id) && Boolean(seen.add(item!.id))); };
  const floors = unique(records(input.floors).map(item => { const floorId = id(item.id); return floorId ? { id: floorId, name: text(item.name, 60) || "Floor" } : null; }));
  const floorIds = new Set(floors.map(floor => floor.id));
  const rooms = unique(records(input.rooms).map(item => { const roomId = id(item.id), floorId = id(item.floorId); return roomId && floorId && floorIds.has(floorId) ? { id: roomId, floorId, name: text(item.name, 60) || "Room", kind: oneOf(item.kind, ROOM_KINDS, "IDF"), notes: notes(item.notes) } : null; }));
  const roomIds = new Set(rooms.map(room => room.id));
  const racks = unique(records(input.racks).map(item => { const rackId = id(item.id), roomId = id(item.roomId); return rackId && roomId && roomIds.has(roomId) ? { id: rackId, roomId, name: text(item.name, 60) || "Rack", kind: oneOf(item.kind, RACK_KINDS, "FOUR_POST"), heightU: integer(item.heightU, 1, 60, 42), notes: notes(item.notes), manufacturer: text(item.manufacturer, 80), model: text(item.model, 120) } : null; }));
  const rackHeights = new Map(racks.map(rack => [rack.id, rack.heightU]));
  const devices = unique(records(input.devices).map(item => {
    const deviceId = id(item.id), rackId = id(item.rackId);
    if (!deviceId || !rackId || !rackHeights.has(rackId)) return null;
    const heightU = integer(item.heightU, 1, 20, 1);
    const category = oneOf(item.category, CATEGORIES, "OTHER");
    let ports = integer(item.ports, 0, 192, 0), sfpPorts = integer(item.sfpPorts, 0, 64, 0);
    // Plans saved before SFP ports existed stored "24-port switch" as 28 ports; split those back into 24 + 4 SFP.
    if (item.sfpPorts === undefined && category === "SWITCH" && ports > 4 && ports % 24 === 4) { ports -= 4; sfpPorts = 4; }
    const labels: Record<string, string> = {};
    if (item.portLabels && typeof item.portLabels === "object") for (const [key, value] of Object.entries(item.portLabels as Record<string, unknown>).slice(0, 300)) { const label = text(value, 60); if (label && portExists({ ports, sfpPorts }, key)) labels[key] = label; }
    return {
      id: deviceId, rackId, name: text(item.name, 80) || "Device", category, manufacturer: text(item.manufacturer, 80), model: text(item.model, 120),
      positionU: integer(item.positionU, 1, 60, 1), heightU, face: item.face === "REAR" ? "REAR" as const : "FRONT" as const, fullDepth: item.fullDepth === true,
      ports, sfpPorts, portLabels: labels, powerWatts: decimal(item.powerWatts, 100_000), poeBudgetWatts: decimal(item.poeBudgetWatts, 100_000), weightLbs: decimal(item.weightLbs, 10_000), notes: notes(item.notes),
    };
  }));
  const links = unique(records(input.links).map(item => {
    const linkId = id(item.id), fromRoomId = id(item.fromRoomId), toRoomId = id(item.toRoomId);
    if (!linkId || !fromRoomId || !toRoomId || fromRoomId === toRoomId || !roomIds.has(fromRoomId) || !roomIds.has(toRoomId)) return null;
    return { id: linkId, fromRoomId, toRoomId, media: oneOf(item.media, MEDIA, "OM4"), strands: integer(item.strands, 0, 10_000, 0), cables: integer(item.cables, 1, 1000, 1), label: text(item.label, 80), notes: notes(item.notes) };
  }));
  return { version: 1, floors, rooms, racks, devices, links, patches: validPatches(devices, records(input.patches)) };
}

// ---------- Ports and patching ----------

export const portExists = (device: Pick<RackDevice, "ports" | "sfpPorts">, port: string) => { const match = /^([ps])(\d{1,3})$/.exec(port); if (!match) return false; const number = Number(match[2]); return number >= 1 && number <= (match[1] === "p" ? device.ports : device.sfpPorts); };
export const portName = (port: string) => port.startsWith("s") ? `SFP ${port.slice(1)}` : `Port ${port.slice(1)}`;
export const portKey = (ref: PortRef) => `${ref.deviceId}:${ref.port}`;

/** Keeps patches whose ends exist, sit in the same rack, and do not reuse a port. */
function validPatches(devices: RackDevice[], raw: Record<string, unknown>[]): Patch[] {
  const byId = new Map(devices.map(device => [device.id, device]));
  const used = new Set<string>(), seen = new Set<string>();
  const ref = (value: unknown): PortRef | null => { if (!value || typeof value !== "object") return null; const item = value as Record<string, unknown>; const deviceId = id(item.deviceId), port = typeof item.port === "string" ? item.port : ""; const device = deviceId ? byId.get(deviceId) : null; return device && portExists(device, port) ? { deviceId: device.id, port } : null; };
  const patches: Patch[] = [];
  for (const item of raw) {
    const patchId = id(item.id), a = ref(item.a), b = ref(item.b);
    if (!patchId || !a || !b || seen.has(patchId) || portKey(a) === portKey(b) || byId.get(a.deviceId)!.rackId !== byId.get(b.deviceId)!.rackId || used.has(portKey(a)) || used.has(portKey(b))) continue;
    seen.add(patchId); used.add(portKey(a)); used.add(portKey(b));
    const length = item.lengthFt == null || item.lengthFt === "" ? null : Number(item.lengthFt) === 0.5 ? 0.5 : integer(item.lengthFt, 1, 100, 3);
    patches.push({ id: patchId, a, b, color: oneOf(item.color, PATCH_COLORS, "BLUE"), lengthFt: length, label: text(item.label, 60) });
  }
  return patches;
}

/** Drops patches and labels that no longer fit their devices (after a port count change or a device removal). */
export const prunePatches = (design: NetworkDesign): NetworkDesign => ({ ...design, patches: validPatches(design.devices, design.patches as unknown as Record<string, unknown>[]) });

/** Which patch, if any, uses a port. */
export function patchAt(design: Pick<NetworkDesign, "patches">, ref: PortRef) {
  const key = portKey(ref);
  return design.patches.find(patch => portKey(patch.a) === key || portKey(patch.b) === key) || null;
}

/** Connects the free ports of one device to the free ports of another in order: panel port 1 to switch port 1, and so on. */
export function autoPatch(design: NetworkDesign, fromId: string, toId: string, color: PatchColor = "BLUE", lengthFt: number | null = null): { design: NetworkDesign; added: number } {
  const from = design.devices.find(device => device.id === fromId), to = design.devices.find(device => device.id === toId);
  if (!from || !to || from.id === to.id || from.rackId !== to.rackId) return { design, added: 0 };
  const used = new Set(design.patches.flatMap(patch => [portKey(patch.a), portKey(patch.b)]));
  const free = (device: RackDevice, prefix: "p" | "s", count: number) => Array.from({ length: count }, (_, index) => `${prefix}${index + 1}`).filter(port => !used.has(`${device.id}:${port}`));
  // Match media: a fiber enclosure's LC ports go to SFP cages; copper goes to copper when both sides have it; otherwise SFP to SFP.
  const fiber = from.category === "FIBER" || to.category === "FIBER";
  const side = (device: RackDevice) => fiber ? (device.category === "FIBER" ? "p" : "s") : from.ports && to.ports ? "p" : "s";
  const ports = (device: RackDevice) => { const prefix = side(device); return free(device, prefix, prefix === "p" ? device.ports : device.sfpPorts); };
  const fromPorts = ports(from), toPorts = ports(to);
  const count = Math.min(fromPorts.length, toPorts.length);
  const added: Patch[] = Array.from({ length: count }, (_, index) => ({ id: newId(), a: { deviceId: from.id, port: fromPorts[index] }, b: { deviceId: to.id, port: toPorts[index] }, color, lengthFt, label: "" }));
  return { design: { ...design, patches: [...design.patches, ...added] }, added: count };
}

// ---------- Range labeling ----------

const MAX_RANGE = 2000;

/** Expands a start and end label into every label between them: "D-101" to "D-124", "1" to "48", "PP1-01" to "PP1-24", or "A" to "H".
 * The last number in the start label counts up (or down) to the end; text around it is kept and zero padding follows the start.
 * The end can be the full label or just its number ("D-101" to "124"). */
export function expandLabelRange(start: string, end: string): { labels: string[] } | { error: string } {
  const from = start.trim(), to = end.trim();
  if (!from) return { error: "Enter a start label." };
  if (!to) return { labels: [from.slice(0, 60)] };
  // Letter ranges: "Cam 1A" to "Cam 1H" (or to just "H") count the last letter when everything before it matches.
  const lettered = /^(.*?)([A-Za-z])$/;
  const la = lettered.exec(from), lb = lettered.exec(to);
  if (la && lb && (lb[1] === la[1] || !lb[1]) && (la[2] === la[2].toUpperCase()) === (lb[2] === lb[2].toUpperCase())) {
    const first = la[2].charCodeAt(0), last = lb[2].charCodeAt(0), step = last >= first ? 1 : -1;
    return { labels: Array.from({ length: Math.abs(last - first) + 1 }, (_, index) => `${la[1]}${String.fromCharCode(first + index * step)}`.slice(0, 60)) };
  }
  const numbered = /^(.*?)(\d+)(\D*)$/;
  const a = numbered.exec(from);
  if (a) {
    const b = numbered.exec(to);
    if (!b || (b[1] || b[3]) && (b[1] !== a[1] || b[3] !== a[3])) return { error: `The end should look like the start, e.g. ${from} to ${a[1]}${String(Number(a[2]) + 23).padStart(a[2].length, "0")}${a[3]}.` };
    const first = Number(a[2]), last = Number(b[2]), step = last >= first ? 1 : -1, count = Math.abs(last - first) + 1;
    if (count > MAX_RANGE) return { error: `That range has ${count.toLocaleString()} labels; the most at once is ${MAX_RANGE.toLocaleString()}.` };
    const width = a[2].length > 1 && a[2].startsWith("0") ? a[2].length : 0;
    return { labels: Array.from({ length: count }, (_, index) => `${a[1]}${String(first + index * step).padStart(width, "0")}${a[3]}`.slice(0, 60)) };
  }
  return { error: "The start needs a number (or a letter) at the end to count from, e.g. D-101." };
}

export type LabelFillOptions = {
  /** Device and port number to put the first label on. */
  startDeviceId: string;
  startPort: number;
  /** Keep going onto the next patch panels down the rack when the first one fills up. */
  continueToNext: boolean;
  /** Replace labels already on ports; when false, labeled ports are skipped and keep their label. */
  overwrite: boolean;
};
export type LabelFillResult = { design: NetworkDesign; applied: number; leftover: number; first: PortRef | null; last: PortRef | null; devices: string[] };

/** The patch panels in a rack in labeling order: top of the rack down, front before rear. */
export function labelOrder(design: Pick<NetworkDesign, "devices">, rackId: string) {
  return design.devices.filter(device => device.rackId === rackId && device.category === "PATCH" && device.ports > 0)
    .sort((a, b) => (b.positionU + b.heightU) - (a.positionU + a.heightU) || (a.face === b.face ? 0 : a.face === "FRONT" ? -1 : 1));
}

/** Writes labels onto front ports in order, starting at a device and port, optionally carrying on to the patch panels below it. */
export function fillPortLabels(design: NetworkDesign, labels: string[], options: LabelFillOptions): LabelFillResult {
  const start = design.devices.find(device => device.id === options.startDeviceId);
  const none: LabelFillResult = { design, applied: 0, leftover: labels.length, first: null, last: null, devices: [] };
  if (!start || !labels.length) return none;
  const order = labelOrder(design, start.rackId);
  const index = order.findIndex(device => device.id === start.id);
  const targets = !options.continueToNext ? [start] : index >= 0 ? order.slice(index) : [start, ...order.filter(device => device.positionU + device.heightU <= start.positionU)];
  const changes = new Map<string, Record<string, string>>();
  let next = 0, first: PortRef | null = null, last: PortRef | null = null;
  for (const [position, device] of targets.entries()) {
    if (next >= labels.length) break;
    const portLabels = { ...device.portLabels };
    let touched = false;
    for (let port = position === 0 ? Math.max(1, Math.round(options.startPort) || 1) : 1; port <= device.ports && next < labels.length; port++) {
      const key = `p${port}`;
      if (!options.overwrite && portLabels[key]) continue;
      portLabels[key] = labels[next++];
      touched = true;
      last = { deviceId: device.id, port: key };
      first ??= last;
    }
    if (touched) changes.set(device.id, portLabels);
  }
  if (!changes.size) return none;
  return {
    design: { ...design, devices: design.devices.map(device => changes.has(device.id) ? { ...device, portLabels: changes.get(device.id)! } : device) },
    applied: next, leftover: labels.length - next, first, last, devices: [...changes.keys()],
  };
}

/** Where a port sits on the faceplate, in faceplate units: 1000 wide, 100 per rack unit. */
export type PortSpot = { port: string; label: string; kind: "rj45" | "sfp" | "lc"; x: number; y: number; w: number; h: number };
export type Decor = { kind: "rect" | "circle" | "line"; x: number; y: number; w: number; h: number; tone: "dark" | "light" | "accent" | "screen" };
export const FACE_WIDTH = 1000, FACE_UNIT = 100;

/** Lays out ports and front-panel details so gear looks like the real thing (like UniFi Design Center's rack view). */
export function faceplate(device: Pick<RackDevice, "category" | "heightU" | "ports" | "sfpPorts">): { ports: PortSpot[]; decor: Decor[] } {
  const height = device.heightU * FACE_UNIT, ports: PortSpot[] = [], decor: Decor[] = [];
  const kind = device.category === "FIBER" ? "lc" as const : "rj45" as const;
  // Grid of ports between x0..x1, `rows` high, grouped every `group` columns.
  const grid = (count: number, prefix: "p" | "s", x0: number, x1: number, rows: number, group: number, portKind: PortSpot["kind"], oddEvenColumns: boolean) => {
    if (!count) return;
    const columns = Math.ceil(count / rows), groups = Math.ceil(columns / group), gap = groups > 1 ? 14 : 0;
    const cell = Math.min(portKind === "sfp" ? 46 : 38, (x1 - x0 - gap * (groups - 1)) / columns);
    const w = cell * (portKind === "sfp" ? 0.88 : 0.82), h = Math.min(w * (portKind === "sfp" ? 0.62 : 0.86), (height - 24) / rows - 8);
    const totalWidth = columns * cell + gap * (groups - 1), start = x0 + (x1 - x0 - totalWidth) / 2;
    const rowPitch = (height - 20) / rows;
    for (let index = 0; index < count; index++) {
      // Switches number ports top/bottom in pairs (1 over 2); panels number left to right, row by row.
      const column = oddEvenColumns ? Math.floor(index / rows) : index % columns;
      const row = oddEvenColumns ? index % rows : Math.floor(index / columns);
      const x = start + column * cell + Math.floor(column / group) * gap + (cell - w) / 2;
      const y = 10 + row * rowPitch + (rowPitch - h) / 2;
      ports.push({ port: `${prefix}${index + 1}`, label: prefix === "s" ? `S${index + 1}` : String(index + 1), kind: portKind, x, y, w, h });
    }
  };
  switch (device.category) {
    case "PATCH": case "FIBER": {
      const rows = Math.max(1, Math.min(device.heightU * 2, Math.ceil(device.ports / 24)));
      grid(device.ports, "p", 70, 930, rows, device.category === "FIBER" ? 12 : 6, kind, false);
      grid(device.sfpPorts, "s", 930, 980, 1, 6, "sfp", false);
      break;
    }
    case "SWITCH": case "ROUTER": {
      decor.push({ kind: "circle", x: 40, y: height / 2, w: 7, h: 7, tone: "accent" });
      const rows = device.ports > 8 || device.heightU > 1 ? 2 : 1;
      const sfpWidth = device.sfpPorts ? Math.min(360, Math.ceil(device.sfpPorts / (device.ports ? 2 : rows)) * 50 + 30) : 0;
      grid(device.ports, "p", 90, 970 - sfpWidth, rows, 6, "rj45", rows > 1);
      grid(device.sfpPorts, "s", device.ports ? 990 - sfpWidth : 90, 970, device.ports ? 2 : rows, 4, "sfp", true);
      break;
    }
    case "MANAGER":
      for (let x = 60; x <= 940; x += 80) decor.push({ kind: "rect", x, y: 18, w: 28, h: height - 36, tone: "dark" });
      decor.push({ kind: "line", x: 40, y: height / 2, w: 920, h: 0, tone: "light" });
      break;
    case "UPS":
      decor.push({ kind: "rect", x: 80, y: height * 0.25, w: 150, h: height * 0.5, tone: "screen" });
      for (let x = 260; x <= 320; x += 30) decor.push({ kind: "circle", x, y: height / 2, w: 9, h: 9, tone: "light" });
      for (let x = 420; x <= 920; x += 22) decor.push({ kind: "line", x, y: 16, w: 0, h: height - 32, tone: "dark" });
      break;
    case "POWER":
      for (let x = 120; x <= 880; x += 95) decor.push({ kind: "rect", x, y: height * 0.22, w: 50, h: height * 0.56, tone: "dark" });
      decor.push({ kind: "circle", x: 950, y: height / 2, w: 10, h: 10, tone: "accent" });
      break;
    case "SERVER": case "RECORDER": {
      const bays = device.heightU >= 2 ? 8 : 4;
      for (let index = 0; index < bays; index++) decor.push({ kind: "rect", x: 70 + index * 72, y: 16, w: 62, h: height - 32, tone: "dark" });
      grid(device.ports, "p", 700, 960, device.heightU >= 2 ? 2 : 1, 4, "rj45", false);
      grid(device.sfpPorts, "s", 700, 960, 1, 4, "sfp", false);
      break;
    }
    case "SHELF":
      decor.push({ kind: "line", x: 30, y: height - 14, w: 940, h: 0, tone: "light" });
      grid(device.ports, "p", 90, 910, 1, 6, "rj45", false);
      break;
    case "BLANK":
      for (let x = 120; x <= 880; x += 40) decor.push({ kind: "line", x, y: height * 0.3, w: 0, h: height * 0.4, tone: "dark" });
      break;
    default:
      grid(device.ports, "p", 90, 910, device.heightU > 1 ? 2 : 1, 6, "rj45", false);
      grid(device.sfpPorts, "s", 910, 980, 1, 4, "sfp", false);
  }
  return { ports, decor };
}

/** Patch cord length from the two port positions (19" rack, 1.75" per U) plus slack, rounded up to a stock length. */
export function estimateCordLength(rack: Pick<Rack, "heightU">, a: { device: Pick<RackDevice, "positionU" | "heightU" | "category" | "ports" | "sfpPorts">; port: string }, b: { device: Pick<RackDevice, "positionU" | "heightU" | "category" | "ports" | "sfpPorts">; port: string }) {
  const spot = (end: typeof a) => { const found = faceplate(end.device).ports.find(item => item.port === end.port); const fromTop = (rack.heightU - (end.device.positionU + end.device.heightU - 1)) * 1.75 + (found ? (found.y + found.h / 2) / FACE_UNIT * 1.75 : 0.875); return { x: found ? (found.x + found.w / 2) / FACE_WIDTH * 17.5 : 8.75, y: fromTop }; };
  const one = spot(a), two = spot(b);
  // Cords leave each port, run to the side manager, travel vertically, and come back: |dx| + |dy| + 12" slack.
  const inches = Math.abs(one.x - two.x) + Math.abs(one.y - two.y) + 12;
  const feet = inches / 12;
  return CORD_LENGTHS.find(length => length >= feet) ?? Math.ceil(feet);
}

export type CordType = "Cat6 patch cord" | "LC-LC fiber jumper" | "SFP DAC cable";
export function cordType(devices: RackDevice[], patch: Patch): CordType {
  const category = (ref: PortRef) => devices.find(device => device.id === ref.deviceId)?.category;
  if (category(patch.a) === "FIBER" || category(patch.b) === "FIBER") return "LC-LC fiber jumper";
  if (patch.a.port.startsWith("s") && patch.b.port.startsWith("s")) return "SFP DAC cable";
  return "Cat6 patch cord";
}

export type ScheduleRow = { patch: Patch; rackId: string; from: string; to: string; fromLabel: string; toLabel: string; lengthFt: number; estimated: boolean; type: CordType };

/** One row per patch cord, ordered by rack and by the "from" device's position (top of rack first). */
export function patchSchedule(design: NetworkDesign): ScheduleRow[] {
  const byId = new Map(design.devices.map(device => [device.id, device]));
  const racks = new Map(design.racks.map(rack => [rack.id, rack]));
  const rows = design.patches.flatMap(patch => {
    let a = byId.get(patch.a.deviceId), b = byId.get(patch.b.deviceId);
    if (!a || !b) return [];
    let [ra, rb] = [patch.a, patch.b];
    // Read top-down: the higher device is "from".
    if (b.positionU > a.positionU) { [a, b] = [b, a]; [ra, rb] = [rb, ra]; }
    const rack = racks.get(a.rackId)!;
    const estimate = estimateCordLength(rack, { device: a, port: ra.port }, { device: b, port: rb.port });
    return [{ patch, rackId: a.rackId, from: `${a.name} · ${portName(ra.port)}`, to: `${b.name} · ${portName(rb.port)}`, fromLabel: a.portLabels[ra.port] || "", toLabel: b.portLabels[rb.port] || "", lengthFt: patch.lengthFt ?? estimate, estimated: patch.lengthFt == null, type: cordType(design.devices, patch), sortU: a.positionU, sortPort: Number(ra.port.slice(1)) + (ra.port.startsWith("s") ? 1000 : 0) }];
  });
  const rackOrder = new Map(design.racks.map((rack, index) => [rack.id, index]));
  return rows.sort((x, y) => (rackOrder.get(x.rackId)! - rackOrder.get(y.rackId)!) || (y.sortU - x.sortU) || (x.sortPort - y.sortPort)).map(row => ({ patch: row.patch, rackId: row.rackId, from: row.from, to: row.to, fromLabel: row.fromLabel, toLabel: row.toLabel, lengthFt: row.lengthFt, estimated: row.estimated, type: row.type }));
}

/** Patch cords to buy, grouped by type, length, and color. */
export function cordList(design: NetworkDesign) {
  const groups = new Map<string, { type: CordType; lengthFt: number; color: PatchColor; quantity: number }>();
  for (const row of patchSchedule(design)) {
    const key = `${row.type}|${row.lengthFt}|${row.patch.color}`;
    const group = groups.get(key);
    if (group) group.quantity += 1; else groups.set(key, { type: row.type, lengthFt: row.lengthFt, color: row.patch.color, quantity: 1 });
  }
  return [...groups.values()].sort((a, b) => a.type.localeCompare(b.type) || a.lengthFt - b.lengthFt || a.color.localeCompare(b.color));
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
    const key = `RACK|${rack.kind}|${rack.heightU}|${rack.manufacturer.toLowerCase()}|${rack.model.toLowerCase()}`;
    const row = rows.get(key);
    if (row) row.quantity += 1;
    else rows.set(key, { name: `${rack.heightU}U ${kind.toLowerCase()}`, category: "OTHER", manufacturer: rack.manufacturer, model: rack.model, quantity: 1 });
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
    patches: design.patches.filter(patch => !design.devices.some(device => rackIds.has(device.rackId) && (device.id === patch.a.deviceId || device.id === patch.b.deviceId))),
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
