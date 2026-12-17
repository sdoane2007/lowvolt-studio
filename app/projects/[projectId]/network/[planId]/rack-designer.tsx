"use client";

import Image from "next/image";
import { PointerEvent as ReactPointerEvent, useEffect, useMemo, useRef, useState } from "react";
import {
  CATEGORIES, CORD_CHOICES, FACE_UNIT, FACE_WIDTH, PATCH_COLORS, RACK_HEIGHTS, RACK_KINDS, RACK_LIBRARY, autoPatch, cordLength, cordList, estimateCordLength, expandLabelRange, faceplate, fillPortLabels, findSlot, labelOrder, newId, patchAt, patchSchedule, placementProblem, portKey, portName, prunePatches, rackSummary, removeFromDesign, roomLabel,
  type Face, type LibraryItem, type NetworkDesign, type Patch, type PatchColor, type PortRef, type Rack, type RackDevice, type Room,
} from "@/app/lib/network-design";
import { CATALOG_MANUFACTURERS, FINISHES, NETWORK_CATALOG, RACK_CATALOG, findCatalogDevice, findCatalogRack, wordmark, type CatalogDevice } from "@/app/lib/network-catalog";

type Update = (change: (current: NetworkDesign) => NetworkDesign) => void;
type Selection = { kind: "device"; id: string } | { kind: "port"; ref: PortRef } | { kind: "patch"; id: string } | null;

const RAIL = 70, NOTE = 400, PAD = 20;
const clip = (value: string, max: number) => value.length > max ? `${value.slice(0, max - 1)}…` : value;
const WIDTH = RAIL * 2 + FACE_WIDTH + NOTE;
/** Zoom relative to "fit the column width". */
const ZOOMS = [1, 1.35, 1.75, 2.25];
const BODY: Partial<Record<RackDevice["category"], string>> = { PATCH: "#1d2228", FIBER: "#2b2f36", MANAGER: "#15191e", SHELF: "#3a4048", BLANK: "#2f353c" };
const categoryColor = (category: RackDevice["category"]) => CATEGORIES.find(item => item.id === category)!.color;
const colorHex = (color: PatchColor) => PATCH_COLORS.find(item => item.id === color)!.hex;
const units = (device: Pick<RackDevice, "positionU" | "heightU">) => device.heightU > 1 ? `U${device.positionU}–U${device.positionU + device.heightU - 1}` : `U${device.positionU}`;

export function RackDesigner({ design, canEdit, rackId, onSelectRack, update }: { design: NetworkDesign; canEdit: boolean; rackId: string; onSelectRack: (id: string) => void; update: Update }) {
  const rack = design.racks.find(item => item.id === rackId) || design.racks[0] || null;
  const [face, setFace] = useState<Face>("FRONT");
  const [selection, setSelection] = useState<Selection>(null);
  const [showCords, setShowCords] = useState(true);
  const [zoom, setZoom] = useState(0);
  const [message, setMessage] = useState("");
  const devices = useMemo(() => rack ? design.devices.filter(device => device.rackId === rack.id) : [], [design.devices, rack]);
  const summary = rack ? rackSummary(rack, design.devices) : null;
  const rackPatches = useMemo(() => { const ids = new Set(devices.map(device => device.id)); return design.patches.filter(patch => ids.has(patch.a.deviceId)); }, [design.patches, devices]);

  useEffect(() => {
    const clear = (event: KeyboardEvent) => { if (event.key === "Escape") setSelection(null); };
    window.addEventListener("keydown", clear);
    return () => window.removeEventListener("keydown", clear);
  }, []);

  const [preview, setPreview] = useState<{ positionU: number; heightU: number } | null>(null);
  function select(next: Selection) { setSelection(next); setMessage(""); }
  function addRack() {
    // The first rack on a plan gets a default floor and MDF so it has a home on the stacking plan.
    const floor = design.floors[0] || { id: newId(), name: "Level 1" };
    const room: Room = (rack && design.rooms.find(item => item.id === rack.roomId)) || design.rooms[0] || { id: newId(), floorId: floor.id, name: "MDF", kind: "MDF", notes: "" };
    const created: Rack = { id: newId(), roomId: room.id, name: `Rack ${String.fromCharCode(65 + design.racks.filter(item => item.roomId === room.id).length % 26)}`, kind: "FOUR_POST", heightU: 42, notes: "", manufacturer: "", model: "" };
    update(current => ({ ...current, floors: current.floors.some(item => item.id === room.floorId) ? current.floors : [...current.floors, floor], rooms: current.rooms.some(item => item.id === room.id) ? current.rooms : [...current.rooms, room], racks: [...current.racks, created] }));
    onSelectRack(created.id); select(null);
  }
  function setRack(changes: Partial<Rack>) { if (rack) update(current => ({ ...current, racks: current.racks.map(item => item.id === rack.id ? { ...item, ...changes } : item) })); }
  function setDevice(id: string, changes: Partial<RackDevice>) {
    const device = devices.find(item => item.id === id);
    if (!device || !rack) return false;
    const problem = placementProblem(rack, devices, { ...device, ...changes });
    if (problem && ("positionU" in changes || "heightU" in changes || "face" in changes || "fullDepth" in changes)) { setMessage(problem); return false; }
    setMessage("");
    update(current => { const next = { ...current, devices: current.devices.map(item => item.id === id ? { ...item, ...changes } : item) }; return "ports" in changes || "sfpPorts" in changes ? prunePatches(next) : next; });
    return true;
  }
  function placeDevice(template: LibraryItem | null, positionU?: number) {
    if (!rack) return;
    const heightU = template?.heightU ?? 1, fullDepth = template?.fullDepth ?? false;
    const candidate = { id: "__new__", positionU: positionU ?? 0, heightU, face, fullDepth };
    const problem = positionU == null ? null : placementProblem(rack, devices, candidate);
    if (problem) { setMessage(problem); return; }
    const slot = positionU ?? findSlot(rack, devices, heightU, face, fullDepth);
    if (slot == null) { setMessage(`No ${heightU}U space is free on the ${face.toLowerCase()} of ${rack.name}.`); return; }
    const device: RackDevice = { id: newId(), rackId: rack.id, name: template?.name || "Custom device", category: template?.category || "OTHER", manufacturer: template?.manufacturer || "", model: template?.model || "", positionU: slot, heightU, face, fullDepth, ports: template?.ports ?? 0, sfpPorts: template?.sfpPorts ?? 0, portLabels: {}, powerWatts: template?.powerWatts ?? 0, poeBudgetWatts: template?.poeBudgetWatts ?? 0, weightLbs: template?.weightLbs ?? 0, notes: "" };
    update(current => ({ ...current, devices: [...current.devices, device] }));
    select({ kind: "device", id: device.id });
  }
  function clickPort(ref: PortRef) {
    const existing = patchAt(design, ref);
    // A second click on a free port while another free port is selected draws a cord between them.
    if (canEdit && !existing && selection?.kind === "port" && !patchAt(design, selection.ref) && portKey(selection.ref) !== portKey(ref)) {
      if (selection.ref.deviceId === ref.deviceId) { setMessage("Patch between two different devices."); return; }
      const patch: Patch = { id: newId(), a: selection.ref, b: ref, color: "BLUE", lengthFt: null, label: "" };
      update(current => ({ ...current, patches: [...current.patches, patch] }));
      select({ kind: "patch", id: patch.id });
      return;
    }
    select(existing ? { kind: "patch", id: existing.id } : { kind: "port", ref });
  }
  const setPatch = (id: string, changes: Partial<Patch>) => update(current => ({ ...current, patches: current.patches.map(item => item.id === id ? { ...item, ...changes } : item) }));
  const setPortLabel = (ref: PortRef, label: string) => update(current => ({ ...current, devices: current.devices.map(item => { if (item.id !== ref.deviceId) return item; const portLabels = { ...item.portLabels }; if (label.trim()) portLabels[ref.port] = label.slice(0, 60); else delete portLabels[ref.port]; return { ...item, portLabels }; }) }));

  return <div className="rack-designer">
    <aside className="rd-left">
      <section className="panel rack-list">
        <div className="panel-head"><div><h2>Racks</h2></div>{canEdit && <button type="button" className="action-button secondary" onClick={addRack}>＋ Rack</button>}</div>
        {design.floors.map(floor => <div key={floor.id} className="rack-list-floor"><b>{floor.name}</b>
          {design.rooms.filter(room => room.floorId === floor.id).map(room => <div key={room.id} className="rack-list-room"><span>{roomLabel(room)}</span>
            {design.racks.filter(item => item.roomId === room.id).map(item => { const itemSummary = rackSummary(item, design.devices); return <button type="button" key={item.id} className={item.id === rack?.id ? "active" : ""} onClick={() => { onSelectRack(item.id); select(null); }}><span>{item.name}</span><small>{item.heightU}U · {itemSummary.percentUsed}% used{itemSummary.problems.length ? " · ⚠" : ""}</small></button>; })}
          </div>)}
        </div>)}
        {!design.racks.length && <p className="rack-empty">No racks yet.</p>}
      </section>
      {canEdit && rack && <section className="panel rd-library">
        <div className="panel-head"><div><h2>Equipment</h2><p>Drag into the rack, or click to place in the highest open space.</p></div></div>
        <Library rack={rack} onPreview={setPreview} onPlace={placeDevice} />
      </section>}
    </aside>

    <div className="rd-center">
      {rack && summary ? <section className="panel">
        <div className="panel-head rack-head">
          {canEdit ? <div className="rack-fields">
            <label className="form-field"><span>Rack name</span><input value={rack.name} maxLength={60} onChange={event => setRack({ name: event.target.value })} /></label>
            <label className="form-field"><span>Room</span><select value={rack.roomId} onChange={event => setRack({ roomId: event.target.value })}>{design.floors.map(floor => <optgroup key={floor.id} label={floor.name}>{design.rooms.filter(room => room.floorId === floor.id).map(room => <option key={room.id} value={room.id}>{roomLabel(room)}</option>)}</optgroup>)}</select></label>
            <label className="form-field"><span>Type</span><select value={rack.kind} onChange={event => setRack({ kind: event.target.value as Rack["kind"] })}>{RACK_KINDS.map(kind => <option key={kind.id} value={kind.id}>{kind.label}</option>)}</select></label>
            <label className="form-field rd-rack-model"><span>Rack model</span><select value={findCatalogRack(rack)?.id || ""} onChange={event => { const model = RACK_CATALOG.find(item => item.id === event.target.value); if (!model) { setRack({ manufacturer: "", model: "" }); return; } const tooHigh = devices.filter(device => device.positionU + device.heightU - 1 > model.heightU); if (tooHigh.length) { setMessage(`Move ${tooHigh.map(device => device.name).join(", ")} below U${model.heightU + 1} first.`); return; } setRack({ manufacturer: model.manufacturer, model: model.model, kind: model.kind, heightU: model.heightU }); }}><option value="">Generic / not specified</option>{RACK_CATALOG.map(item => <option key={item.id} value={item.id}>{item.manufacturer} {item.model} · {item.name}</option>)}</select></label>
            <label className="form-field"><span>Height</span><select value={rack.heightU} onChange={event => { const heightU = Number(event.target.value); const tooHigh = devices.filter(device => device.positionU + device.heightU - 1 > heightU); if (tooHigh.length) { setMessage(`Move ${tooHigh.map(device => device.name).join(", ")} below U${heightU + 1} first.`); return; } setRack({ heightU }); }}>{[...new Set([...RACK_HEIGHTS, rack.heightU])].sort((a, b) => a - b).map(height => <option key={height} value={height}>{height}U</option>)}</select></label>
          </div> : <div><h2>{rack.name}</h2><p>{roomLabel(design.rooms.find(room => room.id === rack.roomId)!)} · {rack.heightU}U {RACK_KINDS.find(kind => kind.id === rack.kind)!.label.toLowerCase()}{rack.model ? ` · ${rack.manufacturer} ${rack.model}` : ""}</p></div>}
          {findCatalogRack(rack)?.photo && <Image className="rd-rack-photo" src={findCatalogRack(rack)!.photo!} alt={`${rack.manufacturer} ${rack.model}`} width={72} height={72} unoptimized />}
          {canEdit && <button type="button" className="danger-link" onClick={() => { if (confirm(`Delete ${rack.name}, its ${devices.length} devices, and their patch cords?`)) { update(current => removeFromDesign(current, { rackId: rack.id })); onSelectRack(""); select(null); } }}>Delete rack</button>}
        </div>
        <div className="report-summary rack-summary">
          <div><span>Space</span><strong>{summary.usedU}U / {rack.heightU}U</strong><small>{summary.freeU}U free</small></div>
          <div><span>Power</span><strong>{summary.powerWatts.toLocaleString()} W</strong><small>{Math.round(summary.powerWatts / 120 * 10) / 10} A at 120 V</small></div>
          <div><span>PoE budget</span><strong>{summary.poeBudgetWatts.toLocaleString()} W</strong></div>
          <div><span>Patching</span><strong>{rackPatches.length} cords</strong><small>{summary.patchPorts} panel / {summary.switchPorts} switch ports</small></div>
        </div>
        {(message || summary.problems.length > 0) && <ul className="rack-problems" role="alert">{message && <li>{message}</li>}{summary.problems.map(problem => <li key={problem}>{problem}</li>)}</ul>}
        <div className="rd-toolbar">
          <div className="rack-face-toggle" role="group" aria-label="Rack face"><button type="button" className={face === "FRONT" ? "active" : ""} onClick={() => setFace("FRONT")}>Front</button><button type="button" className={face === "REAR" ? "active" : ""} onClick={() => setFace("REAR")}>Rear</button></div>
          <label className="price-book-check"><input type="checkbox" checked={showCords} onChange={event => setShowCords(event.target.checked)} /> Show patch cords</label>
          <div className="rd-zoom" role="group" aria-label="Zoom"><button type="button" aria-label="Zoom out" disabled={zoom === 0} onClick={() => setZoom(value => value - 1)}>−</button><span>{zoom === 0 ? "Fit" : `${Math.round(ZOOMS[zoom] * 100)}%`}</span><button type="button" aria-label="Zoom in" disabled={zoom === ZOOMS.length - 1} onClick={() => setZoom(value => value + 1)}>＋</button></div>
          {canEdit && <span className="rd-hint">{selection?.kind === "port" && !patchAt(design, selection.ref) ? "Now click the port to connect it to…" : "Click a port, then another port, to add a patch cord."}</span>}
        </div>
        <RackFace rack={rack} devices={devices} patches={rackPatches} face={face} zoom={ZOOMS[zoom]} showCords={showCords} editable={canEdit} selection={selection}
          onSelectDevice={id => select({ kind: "device", id })} onClickPort={clickPort} onClear={() => select(null)}
          onMove={(id, positionU) => setDevice(id, { positionU })} preview={preview} />
      </section> : <div className="panel"><div className="panel-empty"><b>No rack selected</b>{canEdit ? <>Add a rack to start. A Level 1 MDF is created for the first rack; rename it on the stacking plan.<br /><button type="button" className="action-button" style={{ marginTop: 14 }} onClick={addRack}>＋ Add rack</button></> : "No racks have been designed for this plan yet."}</div></div>}
      {rack && <PatchSchedule design={design} rackId={rack.id} selectedId={selection?.kind === "patch" ? selection.id : ""} onSelect={id => select({ kind: "patch", id })} />}
    </div>

    {rack && <aside className="rd-right"><Inspector design={design} rack={rack} devices={devices} selection={selection} canEdit={canEdit} onClose={() => select(null)} onSelect={select}
      setDevice={setDevice} setPatch={setPatch} setPortLabel={setPortLabel} update={update} setMessage={setMessage} /></aside>}
  </div>;
}

function RackFace({ rack, devices, patches, face, zoom, showCords, editable, selection, onSelectDevice, onClickPort, onClear, onMove, preview }: {
  rack: Rack; devices: RackDevice[]; patches: Patch[]; face: Face; zoom: number; showCords: boolean; editable: boolean; selection: Selection;
  onSelectDevice: (id: string) => void; onClickPort: (ref: PortRef) => void; onClear: () => void; onMove: (id: string, positionU: number) => boolean; preview: { positionU: number; heightU: number } | null;
}) {
  const svgRef = useRef<SVGSVGElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [fitWidth, setFitWidth] = useState(640);
  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    // Track the column width so "Fit" always shows the whole rack face and its labels.
    const observer = new ResizeObserver(([entry]) => setFitWidth(Math.max(280, entry.contentRect.width)));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const scale = fitWidth * zoom / WIDTH;
  const [drag, setDrag] = useState<{ id: string; startY: number; startU: number; positionU: number } | null>(null);
  const height = rack.heightU * FACE_UNIT + PAD * 2;
  const top = (positionU: number, heightU: number) => PAD + (rack.heightU - (positionU + heightU - 1)) * FACE_UNIT;
  const toSvgY = (clientY: number) => { const matrix = svgRef.current!.getScreenCTM()!; return (clientY - matrix.f) / matrix.d; };
  const visible = devices.filter(device => device.face === face || device.fullDepth);
  const own = (device: RackDevice) => device.face === face;
  const byId = new Map(devices.map(device => [device.id, device]));
  const patched = new Map<string, Patch>(patches.flatMap(patch => [[portKey(patch.a), patch], [portKey(patch.b), patch]]));
  const center = (ref: PortRef) => {
    const device = byId.get(ref.deviceId);
    if (!device || !own(device)) return null;
    const spot = faceplate(device).ports.find(item => item.port === ref.port);
    return spot ? { x: RAIL + spot.x + spot.w / 2, y: top(drag?.id === device.id ? drag.positionU : device.positionU, device.heightU) + spot.y + spot.h / 2 } : null;
  };
  const selectedPortKey = selection?.kind === "port" ? portKey(selection.ref) : "";
  const selectedPatch = selection?.kind === "patch" ? selection.id : "";

  function down(event: ReactPointerEvent<SVGGElement>, device: RackDevice) {
    event.stopPropagation();
    onSelectDevice(device.id);
    if (!editable || !own(device)) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    setDrag({ id: device.id, startY: toSvgY(event.clientY), startU: device.positionU, positionU: device.positionU });
  }
  function move(event: ReactPointerEvent<SVGGElement>) {
    if (!drag) return;
    const positionU = Math.max(1, Math.min(rack.heightU, drag.startU - Math.round((toSvgY(event.clientY) - drag.startY) / FACE_UNIT)));
    if (positionU !== drag.positionU) setDrag({ ...drag, positionU });
  }
  function end() { if (drag && drag.positionU !== drag.startU) onMove(drag.id, drag.positionU); setDrag(null); }

  return <div className="rd-face-scroll" ref={scrollRef}>
    <svg ref={svgRef} className="rd-face" viewBox={`0 0 ${WIDTH} ${height}`} width={WIDTH * scale} height={height * scale} onPointerDown={onClear} role="img" aria-label={`${rack.name} ${face.toLowerCase()} view`}>
      <rect className="rd-rack-frame" x={0} y={0} width={RAIL * 2 + FACE_WIDTH} height={height} rx={10} />
      <rect className="rd-rack-opening" x={RAIL} y={PAD} width={FACE_WIDTH} height={rack.heightU * FACE_UNIT} />
      {Array.from({ length: rack.heightU }, (_, index) => { const unit = rack.heightU - index, y = PAD + index * FACE_UNIT; return <g key={unit}>
        <line className="rd-u-line" x1={RAIL} x2={RAIL + FACE_WIDTH} y1={y} y2={y} />
        {[0.2, 0.5, 0.8].map(position => <g key={position}><rect className="rd-hole" x={RAIL / 2 - 7} y={y + FACE_UNIT * position - 7} width={14} height={14} rx={2} /><rect className="rd-hole" x={RAIL + FACE_WIDTH + RAIL / 2 - 7} y={y + FACE_UNIT * position - 7} width={14} height={14} rx={2} /></g>)}
        <text className="rd-u-label" x={RAIL / 2} y={y + FACE_UNIT / 2 + 9} textAnchor="middle">{unit}</text>
      </g>; })}
      {preview && <rect className="rd-drop" x={RAIL} y={top(preview.positionU, preview.heightU)} width={FACE_WIDTH} height={preview.heightU * FACE_UNIT} pointerEvents="none" />}
      {visible.map(device => {
        const positionU = drag?.id === device.id ? drag.positionU : device.positionU;
        const y = top(positionU, device.heightU), h = device.heightU * FACE_UNIT;
        const front = own(device);
        const invalid = drag?.id === device.id && placementProblem(rack, devices, { ...device, positionU }) !== null;
        const selected = selection?.kind === "device" && selection.id === device.id;
        const plate = faceplate(device);
        const catalogItem = findCatalogDevice(device);
        const finish = catalogItem ? FINISHES[catalogItem.finish] : null;
        // Brand name sits in the blank area left of the ports when there is room for it.
        const brand = wordmark(device.manufacturer), firstPortX = plate.ports.length ? Math.min(...plate.ports.map(port => port.x)) : plate.decor.length ? Math.min(...plate.decor.map(shape => shape.x)) : FACE_WIDTH;
        const showBrand = brand && firstPortX - 26 >= brand.length * 10.5 + 8;
        return <g key={device.id} className={`rd-device${front ? "" : " other-side"}${selected ? " selected" : ""}${invalid ? " invalid" : ""}${editable && front ? " draggable" : ""}`} transform={`translate(${RAIL} ${y})`} onPointerDown={event => down(event, device)} onPointerMove={move} onPointerUp={end} onPointerCancel={() => setDrag(null)}>
          <rect className="rd-body" x={1} y={2} width={FACE_WIDTH - 2} height={h - 4} rx={5} fill={front ? finish?.body || BODY[device.category] || "#2a2f37" : undefined} stroke={front && finish ? finish.edge : undefined} />
          {front ? <>
            <rect x={6} y={8} width={10} height={h - 16} rx={3} fill={categoryColor(device.category)} />
            {showBrand && <text className="rd-brand" x={26} y={Math.min(h, FACE_UNIT) - 16} fill={finish?.text || "#aab4be"}>{brand}</text>}
            {plate.decor.map((shape, index) => shape.kind === "circle" ? <circle key={index} className={`rd-decor ${shape.tone}`} cx={shape.x} cy={shape.y} r={shape.w} /> : shape.kind === "line" ? <line key={index} className={`rd-decor ${shape.tone}`} x1={shape.x} y1={shape.y} x2={shape.x + shape.w} y2={shape.y + shape.h} /> : <rect key={index} className={`rd-decor ${shape.tone}`} x={shape.x} y={shape.y} width={shape.w} height={shape.h} rx={4} />)}
            {plate.ports.map(spot => {
              const ref = { deviceId: device.id, port: spot.port }, key = portKey(ref), patch = patched.get(key);
              const label = device.portLabels[spot.port];
              return <g key={spot.port} className={`rd-port ${spot.kind}${patch ? " patched" : ""}${key === selectedPortKey ? " selected" : ""}${patch && patch.id === selectedPatch ? " in-selected" : ""}`} onPointerDown={event => { event.stopPropagation(); onClickPort(ref); }}>
                <rect x={spot.x} y={spot.y} width={spot.w} height={spot.h} rx={spot.kind === "sfp" ? 2 : 3} style={patch ? { stroke: colorHex(patch.color) } : finish ? { stroke: finish.bezel } : undefined} />
                {spot.kind === "rj45" && <rect className="rd-notch" x={spot.x + spot.w * 0.3} y={spot.y + spot.h * 0.62} width={spot.w * 0.4} height={spot.h * 0.28} />}
                {spot.kind === "lc" && <><circle className="rd-notch" cx={spot.x + spot.w * 0.32} cy={spot.y + spot.h / 2} r={spot.w * 0.13} /><circle className="rd-notch" cx={spot.x + spot.w * 0.68} cy={spot.y + spot.h / 2} r={spot.w * 0.13} /></>}
                {label && <circle className="rd-port-labeled" cx={spot.x + spot.w - 4} cy={spot.y + 4} r={4} />}
                <title>{`${device.name} · ${portName(spot.port)}${label ? ` — ${label}` : ""}${patch ? " (patched)" : ""}`}</title>
              </g>;
            })}
          </> : <text className="rd-other-label" x={FACE_WIDTH / 2} y={Math.min(h, FACE_UNIT) / 2 + 10} textAnchor="middle">{device.name} · mounted on the {device.face === "FRONT" ? "front" : "rear"}</text>}
          {front && <text className="rd-note" x={FACE_WIDTH + RAIL + 18} y={Math.min(h, FACE_UNIT) / 2 + 2}>{clip(device.name, 24)}</text>}
          {front && <text className="rd-note-sub" x={FACE_WIDTH + RAIL + 18} y={Math.min(h, FACE_UNIT) / 2 + 26}>{clip(`${units({ positionU, heightU: device.heightU })}${device.model ? ` · ${[device.manufacturer, device.model].filter(Boolean).join(" ")}` : ""}`, 34)}</text>}
          <title>{`${device.name} — ${units({ positionU, heightU: device.heightU })}`}</title>
        </g>;
      })}
      {showCords && patches.map(patch => {
        const a = center(patch.a), b = center(patch.b);
        if (!a || !b) return null;
        // Cords sag toward the rack's side manager, so short runs still read as separate curves.
        const bend = Math.max(60, Math.abs(b.y - a.y) * 0.5);
        const [upper, lower] = a.y <= b.y ? [a, b] : [b, a];
        const path = `M ${upper.x} ${upper.y} C ${upper.x} ${upper.y + bend}, ${lower.x} ${lower.y - bend}, ${lower.x} ${lower.y}`;
        return <g key={patch.id} className={`rd-cord${patch.id === selectedPatch ? " selected" : ""}`}><path d={path} className="rd-cord-shadow" /><path d={path} stroke={colorHex(patch.color)} className="rd-cord-line" /></g>;
      })}
    </svg>
  </div>;
}

function Inspector({ design, rack, devices, selection, canEdit, onClose, onSelect, setDevice, setPatch, setPortLabel, update, setMessage }: {
  design: NetworkDesign; rack: Rack; devices: RackDevice[]; selection: Selection; canEdit: boolean; onClose: () => void; onSelect: (selection: Selection) => void;
  setDevice: (id: string, changes: Partial<RackDevice>) => boolean; setPatch: (id: string, changes: Partial<Patch>) => void; setPortLabel: (ref: PortRef, label: string) => void; update: Update; setMessage: (message: string) => void;
}) {
  const [target, setTarget] = useState("");
  const [color, setColor] = useState<PatchColor>("BLUE");
  const [length, setLength] = useState("");
  const head = (title: string, subtitle: string) => <div className="panel-head"><div><h2>{title}</h2><p>{subtitle}</p></div><button type="button" className="icon-button" aria-label="Close" onClick={onClose}>×</button></div>;

  if (selection?.kind === "port") {
    const device = devices.find(item => item.id === selection.ref.deviceId);
    if (!device) return null;
    return <section className="panel">{head(portName(selection.ref.port), device.name)}
      <div className="rack-device-form">
        <label className="form-field full"><span>Port label</span><input value={device.portLabels[selection.ref.port] || ""} disabled={!canEdit} maxLength={60} placeholder="e.g. D-101 Lobby camera" onChange={event => setPortLabel(selection.ref, event.target.value)} /></label>
        <p className="rd-help full">{canEdit ? "Click another free port in the rack to connect a patch cord to this one." : "Not patched."}</p>
      </div>
    </section>;
  }

  if (selection?.kind === "patch") {
    const patch = design.patches.find(item => item.id === selection.id);
    if (!patch) return null;
    const a = devices.find(item => item.id === patch.a.deviceId), b = devices.find(item => item.id === patch.b.deviceId);
    if (!a || !b) return null;
    const estimate = estimateCordLength(rack, { device: a, port: patch.a.port }, { device: b, port: patch.b.port });
    const end = (device: RackDevice, ref: PortRef) => <div className="rd-end"><b>{device.name}</b><span>{portName(ref.port)}</span><input value={device.portLabels[ref.port] || ""} disabled={!canEdit} maxLength={60} placeholder="Port label" aria-label={`Label for ${device.name} ${portName(ref.port)}`} onChange={event => setPortLabel(ref, event.target.value)} /></div>;
    return <section className="panel">{head("Patch cord", `${cordLength(patch.lengthFt ?? estimate)}${patch.lengthFt == null ? " (estimated)" : ""}`)}
      <div className="rack-device-form">
        <div className="rd-ends full">{end(a, patch.a)}<span className="rd-arrow">↔</span>{end(b, patch.b)}</div>
        <div className="full"><span className="rd-field-label">Color</span><div className="rd-swatches">{PATCH_COLORS.map(item => <button type="button" key={item.id} disabled={!canEdit} className={patch.color === item.id ? "active" : ""} style={{ background: item.hex }} aria-label={item.label} title={item.label} onClick={() => setPatch(patch.id, { color: item.id })} />)}</div></div>
        <label className="form-field"><span>Length</span><select value={patch.lengthFt ?? ""} disabled={!canEdit} onChange={event => setPatch(patch.id, { lengthFt: event.target.value ? Number(event.target.value) : null })}><option value="">Auto ({cordLength(estimate)})</option>{CORD_CHOICES.map(length => <option key={length} value={length}>{cordLength(length)}</option>)}</select></label>
        <label className="form-field"><span>Cord label</span><input value={patch.label} disabled={!canEdit} maxLength={60} onChange={event => setPatch(patch.id, { label: event.target.value })} /></label>
        {canEdit && <div className="rack-device-actions full"><button type="button" className="danger-link" onClick={() => { update(current => ({ ...current, patches: current.patches.filter(item => item.id !== patch.id) })); onClose(); }}>Remove patch cord</button></div>}
      </div>
    </section>;
  }

  if (selection?.kind === "device") {
    const selected = devices.find(item => item.id === selection.id);
    if (!selected) return null;
    const targets = devices.filter(item => item.id !== selected.id && (item.ports || item.sfpPorts));
    const used = design.patches.filter(patch => patch.a.deviceId === selected.id || patch.b.deviceId === selected.id).length;
    const labeled = Object.keys(selected.portLabels).length;
    const catalogItem = findCatalogDevice(selected);
    const product = catalogItem && <div className="rd-product">{catalogItem.photo ? <Image src={catalogItem.photo} alt={`${catalogItem.manufacturer} ${catalogItem.model}`} width={120} height={120} unoptimized /> : <div className="rd-product-none">No photo yet</div>}<div><b>{catalogItem.manufacturer} {catalogItem.model}</b><span>{catalogItem.name}</span>{catalogItem.note && <small>{catalogItem.note}</small>}<small>Typical specs; confirm on the <a href={catalogItem.source} target="_blank" rel="noreferrer">manufacturer&apos;s page</a>.</small></div></div>;
    const differs = catalogItem && (["category", "heightU", "fullDepth", "ports", "sfpPorts", "poeBudgetWatts"] as const).some(key => catalogItem[key] !== selected[key]);
    if (!canEdit) return <section className="panel">{head(selected.name, `${units(selected)} · ${selected.face === "FRONT" ? "front" : "rear"}`)}{product}<div className="rack-device-readonly">{[selected.manufacturer, selected.model].filter(Boolean).join(" ") || "No model specified"}<br />{selected.ports} ports{selected.sfpPorts ? ` + ${selected.sfpPorts} SFP` : ""} · {used} patched{selected.notes && <p>{selected.notes}</p>}</div></section>;
    return <section className="panel">{head("Equipment", `${units(selected)} · ${selected.face === "FRONT" ? "front" : "rear"}${selected.fullDepth ? " · full depth" : ""}`)}
      {product}
      {differs && <div className="rd-catalog-apply"><span>This model&apos;s catalog specs differ from what&apos;s entered.</span><button type="button" className="print-duplicate" onClick={() => setDevice(selected.id, { category: catalogItem!.category, heightU: catalogItem!.heightU, fullDepth: catalogItem!.fullDepth, ports: catalogItem!.ports, sfpPorts: catalogItem!.sfpPorts, poeBudgetWatts: catalogItem!.poeBudgetWatts, powerWatts: catalogItem!.powerWatts || selected.powerWatts })}>Use catalog specs</button></div>}
      <div className="rack-device-form">
        <label className="form-field full"><span>Name / label</span><input value={selected.name} maxLength={80} onChange={event => setDevice(selected.id, { name: event.target.value })} /></label>
        <label className="form-field"><span>Manufacturer</span><input value={selected.manufacturer} maxLength={80} onChange={event => setDevice(selected.id, { manufacturer: event.target.value })} /></label>
        <label className="form-field"><span>Model</span><input value={selected.model} maxLength={120} list="rd-catalog-models" onChange={event => { const model = event.target.value; const match = NETWORK_CATALOG.find(item => item.model === model); setDevice(selected.id, match && !selected.manufacturer ? { model, manufacturer: match.manufacturer } : { model }); }} /><datalist id="rd-catalog-models">{NETWORK_CATALOG.filter(item => !selected.manufacturer || item.manufacturer.toLowerCase() === selected.manufacturer.toLowerCase()).map(item => <option key={item.id} value={item.model}>{item.manufacturer} · {item.name}</option>)}</datalist></label>
        <label className="form-field"><span>Type</span><select value={selected.category} onChange={event => setDevice(selected.id, { category: event.target.value as RackDevice["category"] })}>{CATEGORIES.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
        <label className="form-field"><span>Mounted on</span><select value={selected.face} onChange={event => setDevice(selected.id, { face: event.target.value as Face })}><option value="FRONT">Front</option><option value="REAR">Rear</option></select></label>
        <label className="form-field"><span>Bottom U</span><input type="number" min={1} max={rack.heightU} value={selected.positionU} onChange={event => setDevice(selected.id, { positionU: Number(event.target.value) || 1 })} /></label>
        <label className="form-field"><span>Height (U)</span><input type="number" min={1} max={20} value={selected.heightU} onChange={event => setDevice(selected.id, { heightU: Math.max(1, Number(event.target.value) || 1) })} /></label>
        <label className="form-field"><span>{selected.category === "FIBER" ? "LC ports" : "RJ45 ports"}</span><input type="number" min={0} max={192} value={selected.ports} onChange={event => setDevice(selected.id, { ports: Math.max(0, Math.min(192, Math.round(Number(event.target.value) || 0))) })} /></label>
        <label className="form-field"><span>SFP ports</span><input type="number" min={0} max={64} value={selected.sfpPorts} onChange={event => setDevice(selected.id, { sfpPorts: Math.max(0, Math.min(64, Math.round(Number(event.target.value) || 0))) })} /></label>
        <label className="price-book-check full"><input type="checkbox" checked={selected.fullDepth} onChange={event => setDevice(selected.id, { fullDepth: event.target.checked })} /> Full depth (blocks front and rear)</label>
        <label className="form-field"><span>Power draw (W)</span><input type="number" min={0} value={selected.powerWatts} onChange={event => setDevice(selected.id, { powerWatts: Math.max(0, Number(event.target.value) || 0) })} /></label>
        <label className="form-field"><span>PoE budget (W)</span><input type="number" min={0} value={selected.poeBudgetWatts} onChange={event => setDevice(selected.id, { poeBudgetWatts: Math.max(0, Number(event.target.value) || 0) })} /></label>
        <label className="form-field"><span>Weight (lb)</span><input type="number" min={0} value={selected.weightLbs} onChange={event => setDevice(selected.id, { weightLbs: Math.max(0, Number(event.target.value) || 0) })} /></label>
        <label className="form-field full"><span>Notes</span><textarea rows={2} value={selected.notes} onChange={event => setDevice(selected.id, { notes: event.target.value })} /></label>
        {(selected.ports > 0 || selected.sfpPorts > 0) && targets.length > 0 && <div className="rd-autopatch full">
          <span className="rd-field-label">Auto-patch</span>
          <p>Connect this device&apos;s free ports, in order, to another device&apos;s free ports ({used} of {selected.ports + selected.sfpPorts} already patched).</p>
          <div className="proposal-inline"><select aria-label="Auto-patch to" value={target} onChange={event => setTarget(event.target.value)}><option value="">Patch to…</option>{targets.map(item => <option key={item.id} value={item.id}>{item.name} ({units(item)})</option>)}</select>
            <select aria-label="Cord color" value={color} onChange={event => setColor(event.target.value as PatchColor)}>{PATCH_COLORS.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select>
            <select aria-label="Cord length" value={length} onChange={event => setLength(event.target.value)}><option value="">Auto length</option>{CORD_CHOICES.map(item => <option key={item} value={item}>{cordLength(item)}</option>)}</select>
            <button type="button" className="action-button secondary" disabled={!target} onClick={() => { const result = autoPatch(design, selected.id, target, color, length ? Number(length) : null); if (!result.added) { setMessage("No matching free ports to connect (copper to copper, fiber to SFP)."); return; } update(() => result.design); setMessage(""); onSelect({ kind: "device", id: selected.id }); }}>Patch</button></div>
        </div>}
        {selected.ports > 0 && <RangeLabeler design={design} rack={rack} deviceId={selected.id} update={update} key={selected.id} />}
        {selected.ports > 0 && <details className="rd-labels full"><summary>Port labels ({labeled} of {selected.ports})</summary><div>{Array.from({ length: selected.ports }, (_, index) => `p${index + 1}`).map(port => <label key={port}><span>{port.slice(1)}</span><input value={selected.portLabels[port] || ""} maxLength={60} onChange={event => setPortLabel({ deviceId: selected.id, port }, event.target.value)} /></label>)}</div></details>}
        <div className="rack-device-actions full">
          <button type="button" className="print-duplicate" onClick={() => setDevice(selected.id, { positionU: selected.positionU + 1 })}>Up 1U</button>
          <button type="button" className="print-duplicate" onClick={() => setDevice(selected.id, { positionU: selected.positionU - 1 })}>Down 1U</button>
          <button type="button" className="print-duplicate" onClick={() => { const positionU = findSlot(rack, devices, selected.heightU, selected.face, selected.fullDepth); if (positionU == null) { setMessage("No free space for a copy."); return; } const copy = { ...selected, id: newId(), positionU, portLabels: {} }; update(current => ({ ...current, devices: [...current.devices, copy] })); onSelect({ kind: "device", id: copy.id }); }}>Duplicate</button>
          <button type="button" className="danger-link" onClick={() => { update(current => prunePatches({ ...current, devices: current.devices.filter(item => item.id !== selected.id) })); onClose(); }}>Remove{used ? ` (and ${used} cords)` : ""}</button>
        </div>
      </div>
    </section>;
  }

  return <section className="panel rd-tips"><div className="panel-head"><div><h2>Rack layout</h2><p>Select equipment, a port, or a patch cord.</p></div></div>
    <ul><li><b>Add gear:</b> drag it from Equipment into the rack, or click it.</li><li><b>Move gear:</b> drag it up or down.</li><li><b>Patch:</b> click a port, then the port it connects to. Colored outlines show patched ports.</li><li><b>Auto-patch:</b> select a patch panel and use “Patch to…” to connect it to a switch port by port.</li><li><b>Label ports</b> with drop IDs so the schedule reads like your labels.</li></ul>
    {canEdit && labelOrder(design, rack.id).length > 0 && <div className="rack-device-form"><RangeLabeler design={design} rack={rack} update={update} /></div>}
  </section>;
}

/** Labels a run of ports from a start and end label (D-101 → D-148), carrying on to the next patch panels down the rack. */
function RangeLabeler({ design, rack, deviceId, update }: { design: NetworkDesign; rack: Rack; deviceId?: string; update: Update }) {
  const panels = labelOrder(design, rack.id);
  const [pickedId, setPickedId] = useState(panels[0]?.id || "");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [startPort, setStartPort] = useState(1);
  const [continueToNext, setContinueToNext] = useState(true);
  const [overwrite, setOverwrite] = useState(true);
  const [done, setDone] = useState("");
  const device = design.devices.find(item => item.id === (deviceId || pickedId)) || panels[0];
  if (!device) return null;
  const others = panels.some(item => item.id !== device.id);
  const range = start.trim() ? expandLabelRange(start, end) : null;
  const options = { startDeviceId: device.id, startPort, continueToNext: continueToNext && others, overwrite };
  const result = range && "labels" in range ? fillPortLabels(design, range.labels, options) : null;
  const where = (ref: PortRef) => `${design.devices.find(item => item.id === ref.deviceId)?.name} port ${ref.port.slice(1)}`;
  const preview = !range ? "" : "error" in range ? range.error : !result?.applied ? "No open ports to label from here." : `${result.applied} label${result.applied === 1 ? "" : "s"}: ${where(result.first!)} → ${where(result.last!)}${result.devices.length > 1 ? ` (${result.devices.length} panels)` : ""}.${result.leftover ? ` ${result.leftover} won't fit; add a panel or shorten the range.` : ""}`;
  function apply() {
    if (!range || !("labels" in range)) return;
    const labels = range.labels;
    update(current => fillPortLabels(current, labels, options).design);
    setDone(`Labeled ${result?.applied ?? 0} ports.`);
    setStart(""); setEnd("");
  }
  return <div className="rd-autopatch rd-range full">
    <span className="rd-field-label">{deviceId ? "Label a range" : "Label patch panels"}</span>
    <p>Enter the first and last label, e.g. <b>D-101</b> to <b>D-148</b>. Ports fill in order{others ? ", top of the rack down, onto the next panel when one is full" : ""}.</p>
    <div className="rd-range-grid">
      {!deviceId && <label className="form-field full"><span>Start on panel</span><select value={device.id} onChange={event => { setPickedId(event.target.value); setStartPort(1); }}>{panels.map(item => <option key={item.id} value={item.id}>{item.name} ({units(item)})</option>)}</select></label>}
      <label className="form-field"><span>Start label</span><input value={start} maxLength={60} placeholder="D-101" onChange={event => { setStart(event.target.value); setDone(""); }} /></label>
      <label className="form-field"><span>End label</span><input value={end} maxLength={60} placeholder="D-148" onChange={event => { setEnd(event.target.value); setDone(""); }} /></label>
      <label className="form-field"><span>First port</span><input type="number" min={1} max={device.ports} value={startPort} onChange={event => setStartPort(Math.max(1, Math.min(device.ports, Math.round(Number(event.target.value)) || 1)))} /></label>
      <div className="rd-range-checks">
        {others && <label className="price-book-check"><input type="checkbox" checked={continueToNext} onChange={event => setContinueToNext(event.target.checked)} /> Continue to next panels</label>}
        <label className="price-book-check"><input type="checkbox" checked={overwrite} onChange={event => setOverwrite(event.target.checked)} /> Replace existing labels</label>
      </div>
    </div>
    {(preview || done) && <p className={`rd-range-preview${range && "error" in range ? " error" : ""}`} role="status">{preview || done}</p>}
    <button type="button" className="action-button secondary" disabled={!result?.applied} onClick={apply}>Apply labels</button>
  </div>;
}

function PatchSchedule({ design, rackId, selectedId, onSelect }: { design: NetworkDesign; rackId: string; selectedId: string; onSelect: (id: string) => void }) {
  const rows = useMemo(() => patchSchedule(design).filter(row => row.rackId === rackId), [design, rackId]);
  const cords = useMemo(() => { const ids = new Set(design.devices.filter(device => device.rackId === rackId).map(device => device.id)); return cordList({ ...design, patches: design.patches.filter(patch => ids.has(patch.a.deviceId)) }); }, [design, rackId]);
  function exportCsv() {
    const escape = (value: string | number) => { const text = String(value); return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text; };
    const csv = [["#", "From", "From label", "To", "To label", "Cord", "Length (ft)", "Color", "Cord label"], ...rows.map((row, index) => [index + 1, row.from, row.fromLabel, row.to, row.toLabel, row.type, row.lengthFt, PATCH_COLORS.find(item => item.id === row.patch.color)!.label, row.patch.label])].map(line => line.map(escape).join(",")).join("\r\n");
    const href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    Object.assign(document.createElement("a"), { href, download: `${design.racks.find(rack => rack.id === rackId)?.name || "rack"}-patch-schedule.csv`.replace(/[^a-z0-9_.-]+/gi, "-") }).click();
    window.setTimeout(() => URL.revokeObjectURL(href), 1000);
  }
  if (!rows.length) return null;
  return <section className="panel rd-schedule">
    <div className="panel-head"><div><h2>Patch schedule</h2><p>{rows.length} cords · {cords.map(cord => `${cord.quantity}× ${cordLength(cord.lengthFt)} ${PATCH_COLORS.find(item => item.id === cord.color)!.label.toLowerCase()} ${cord.type.toLowerCase()}`).join(" · ")}</p></div><button type="button" className="action-button secondary" onClick={exportCsv}>↓ CSV</button></div>
    <div className="report-table-wrap"><table className="report-table rd-schedule-table"><thead><tr><th>#</th><th>From</th><th>To</th><th>Cord</th><th className="numeric">Length</th></tr></thead><tbody>
      {rows.map((row, index) => <tr key={row.patch.id} className={row.patch.id === selectedId ? "selected" : ""} onClick={() => onSelect(row.patch.id)}>
        <td>{index + 1}</td>
        <td>{row.from}{row.fromLabel && <small>{row.fromLabel}</small>}</td>
        <td>{row.to}{row.toLabel && <small>{row.toLabel}</small>}</td>
        <td><i className="rd-swatch" style={{ background: colorHex(row.patch.color) }} />{row.type}{row.patch.label && <small>{row.patch.label}</small>}</td>
        <td className="numeric">{cordLength(row.lengthFt)}{row.estimated && <small>est.</small>}</td>
      </tr>)}
    </tbody></table></div>
  </section>;
}

function Library({ rack, onPreview, onPlace }: {
  rack: Rack | null | undefined;
  onPreview: (value: { positionU: number; heightU: number } | null) => void;
  onPlace: (item: LibraryItem, positionU?: number) => void;
}) {
  const gesture = useRef<{ id: number; x: number; y: number; moved: boolean } | null>(null);
  const suppressClick = useRef(false);
  function track(event: ReactPointerEvent<HTMLButtonElement>, item: LibraryItem, finish: boolean) {
    const start = gesture.current;
    if (!start || start.id !== event.pointerId) return;
    const { clientX: x, clientY: y } = event;
    if (Math.hypot(x - start.x, y - start.y) >= 5) start.moved = true;
    if (finish) gesture.current = null;
    if (!start.moved) return;
    suppressClick.current = true;
    const svg = document.elementFromPoint(x, y)?.closest<SVGSVGElement>("svg.rd-face");
    const matrix = svg?.getScreenCTM();
    if (!rack || !svg || !matrix || !event.currentTarget.closest(".rack-designer")?.contains(svg)) {
      onPreview(null);
      return;
    }
    const row = Math.floor(((y - matrix.f) / matrix.d - PAD) / FACE_UNIT);
    const topU = Math.max(1, Math.min(rack.heightU, rack.heightU - row));
    const positionU = Math.max(1, topU - item.heightU + 1);
    onPreview(finish ? null : { positionU, heightU: item.heightU });
    if (finish) onPlace(item, positionU);
  }
  const [query, setQuery] = useState("");
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = (item: LibraryItem) => terms.every(term => [item.name, item.manufacturer || "", item.model || "", CATEGORIES.find(entry => entry.id === item.category)!.label].some(value => value.toLowerCase().includes(term)));
  const groups: { name: string; items: LibraryItem[] }[] = [{ name: "Generic", items: RACK_LIBRARY }, ...CATALOG_MANUFACTURERS.map(name => ({ name, items: NETWORK_CATALOG.filter(item => item.manufacturer === name) }))];
  const row = (item: LibraryItem) => {
    const photo = (item as Partial<CatalogDevice>).photo;
    return <button type="button" key={item.key} draggable={false} style={{ touchAction: 'none', userSelect: 'none' }} title={item.model ? `${item.manufacturer} ${item.model}` : item.name}
      onPointerDown={event => {
        if (!event.isPrimary || event.button !== 0) return;
        suppressClick.current = false;
        event.currentTarget.setPointerCapture(event.pointerId);
        gesture.current = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
      }}
      onPointerMove={event => track(event, item, false)}
      onPointerUp={event => track(event, item, true)}
      onLostPointerCapture={event => {
        if (gesture.current?.id === event.pointerId) { gesture.current = null; onPreview(null); }
      }}
      onClick={event => { if (!event.detail || !suppressClick.current) onPlace(item); }}>
      {photo ? <Image className="rd-thumb" src={photo} alt="" width={40} height={40} unoptimized draggable={false} /> : <i style={{ background: categoryColor(item.category) }} />}
      <span>{item.name}{item.model && <small>{item.manufacturer} {item.model}</small>}</span><em>{item.heightU}U</em>
    </button>;
  };
  return <div className="rd-library-body">
    <label className="search-box rd-library-search"><input type="search" placeholder="Search make, model, or type…" value={query} onChange={event => setQuery(event.target.value)} aria-label="Search equipment" /></label>
    {terms.length ? <div className="rack-library">{groups.flatMap(group => group.items.filter(matches)).map(row)}{!groups.some(group => group.items.some(matches)) && <p className="rack-empty">No matching equipment.</p>}</div>
      : groups.map(group => <details key={group.name} open={group.name === "Generic"}><summary>{group.name} <span>{group.items.length}</span></summary><div className="rack-library">{group.items.map(row)}{group.name === "Generic" && row({ key: "custom", group: "Generic", name: "Custom device", category: "OTHER", heightU: 1, fullDepth: false, ports: 0, sfpPorts: 0, powerWatts: 0, poeBudgetWatts: 0, weightLbs: 0 })}</div></details>)}
  </div>;
}
