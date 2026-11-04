"use client";

import Link from "next/link";
import { PointerEvent as ReactPointerEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BackboneLink, CATEGORIES, MEDIA, RACK_HEIGHTS, RACK_KINDS, RACK_LIBRARY, ROOM_KINDS, backboneTotals, findSlot, newId, placementProblem, rackBillOfMaterials, rackSummary, removeFromDesign, roomLabel, stackingLayout,
  type Face, type NetworkDesign, type Rack, type RackDevice, type Room,
} from "@/app/lib/network-design";

type View = "racks" | "stacking";
type SaveState = "saved" | "dirty" | "saving" | "error";
const U_PX = 18;
const categoryColor = (category: RackDevice["category"]) => CATEGORIES.find(item => item.id === category)!.color;
const fit = (value: string, max = 36) => value.length > max ? `${value.slice(0, max - 1)}…` : value;

type Snapshot = { name: string; design: NetworkDesign };

export function NetworkPlanEditor({ projectId, planId }: { projectId: string; planId: string }) {
  const [design, setDesign] = useState<NetworkDesign | null>(null);
  const [name, setName] = useState("");
  const [projectName, setProjectName] = useState("");
  const [canEdit, setCanEdit] = useState(false);
  const [view, setView] = useState<View>("racks");
  const [rackId, setRackId] = useState("");
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const [error, setError] = useState("");
  const [exporting, setExporting] = useState(false);
  const baseRef = useRef(0);
  const latestRef = useRef<Snapshot | null>(null);
  const pendingRef = useRef<Snapshot | null>(null);
  const savingRef = useRef(false);
  const url = `/api/projects/${projectId}/network-plans/${planId}`;

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const response = await fetch(url, { cache: "no-store" });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || "The network plan could not be loaded.");
        if (cancelled) return;
        baseRef.current = payload.plan.updatedAt;
        latestRef.current = { name: payload.plan.name, design: payload.plan.design };
        setDesign(payload.plan.design); setName(payload.plan.name); setProjectName(payload.projectName || ""); setCanEdit(payload.canEdit);
        setRackId(payload.plan.design.racks[0]?.id || "");
      } catch (cause) { if (!cancelled) setError(cause instanceof Error ? cause.message : "The network plan could not be loaded."); }
    })();
    return () => { cancelled = true; };
  }, [url]);

  const save = useCallback(async (keepalive = false) => {
    const next = pendingRef.current;
    if (!next || savingRef.current) return;
    savingRef.current = true; pendingRef.current = null; setSaveState("saving");
    try {
      const response = await fetch(url, { method: "PUT", keepalive, headers: { "content-type": "application/json" }, body: JSON.stringify({ ...next, baseUpdatedAt: baseRef.current }) });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "The network plan could not be saved.");
      baseRef.current = payload.updatedAt;
      setSaveState(pendingRef.current ? "dirty" : "saved"); setError("");
    } catch (cause) {
      // Keep the unsaved version so the next edit (or Retry) sends it again, unless a newer one is already queued.
      pendingRef.current = pendingRef.current ?? next;
      setSaveState("error"); setError(cause instanceof Error ? cause.message : "The network plan could not be saved.");
    } finally { savingRef.current = false; }
  }, [url]);

  // Autosave a moment after the last change, and flush when leaving the page.
  useEffect(() => {
    if (saveState !== "dirty") return;
    // If an earlier save is still running, wait for it rather than dropping this change.
    let timer = 0;
    const tick = () => { if (savingRef.current) timer = window.setTimeout(tick, 400); else void save(); };
    timer = window.setTimeout(tick, 1200);
    return () => window.clearTimeout(timer);
  }, [saveState, design, name, save]);
  useEffect(() => {
    const flush = () => { if (pendingRef.current) void save(true); };
    window.addEventListener("pagehide", flush);
    return () => { window.removeEventListener("pagehide", flush); flush(); };
  }, [save]);
  useEffect(() => {
    if (saveState === "saved") return;
    const warn = (event: BeforeUnloadEvent) => { if (pendingRef.current) event.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [saveState]);

  const queue = useCallback((snapshot: Snapshot) => { latestRef.current = snapshot; pendingRef.current = snapshot; setSaveState("dirty"); }, []);
  const update = useCallback((change: (current: NetworkDesign) => NetworkDesign) => {
    setDesign(current => {
      if (!current) return current;
      const next = change(current);
      latestRef.current = { name: latestRef.current?.name ?? "", design: next };
      pendingRef.current = latestRef.current;
      return next;
    });
    setSaveState("dirty");
  }, []);

  async function downloadPdf() {
    if (!design || exporting) return;
    setExporting(true); setError("");
    try {
      const { buildNetworkDesignPdf } = await import("@/app/lib/network-design-pdf");
      const { blob, fileName } = await buildNetworkDesignPdf(design, projectName, name);
      const href = URL.createObjectURL(blob);
      Object.assign(document.createElement("a"), { href, download: fileName }).click();
      window.setTimeout(() => URL.revokeObjectURL(href), 2000);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The PDF could not be created."); }
    finally { setExporting(false); }
  }

  async function removePlan() {
    if (!confirm(`Delete the network plan “${name}”? This cannot be undone.`)) return;
    pendingRef.current = null;
    const response = await fetch(url, { method: "DELETE" });
    if (response.ok) window.location.assign(`/projects/${projectId}?tab=network`);
    else setError((await response.json().catch(() => ({}))).error || "The network plan could not be deleted.");
  }

  const back = <p className="detail-back"><Link href={`/projects/${projectId}?tab=network`}>← {projectName || "Project"} · Network plans</Link></p>;
  if (!design) return <div className="app-main">{back}{error ? <div className="error-banner" role="alert">{error}</div> : <div className="loading-line" />}</div>;

  const status = { saved: "All changes saved", dirty: "Unsaved changes…", saving: "Saving…", error: "Not saved" }[saveState];
  return <div className="app-main network-plan-page">
    {back}
    <div className="page-title-row">
      <div className="network-plan-title"><p className="page-kicker">Network plan · racks &amp; stacking</p>{canEdit ? <input aria-label="Network plan name" value={name} maxLength={80} onChange={event => { setName(event.target.value); queue({ name: event.target.value, design }); }} /> : <h1 className="page-title">{name}</h1>}</div>
      <div className="page-actions network-toolbar-actions">
        {canEdit && <span className={`network-save-state ${saveState}`} role="status">{status}{saveState === "error" && <button type="button" className="print-duplicate" onClick={() => { pendingRef.current = pendingRef.current ?? latestRef.current; void save(); }}>Retry</button>}</span>}
        <button type="button" className="action-button secondary" disabled={exporting || (!design.racks.length && !design.floors.length)} onClick={() => void downloadPdf()}>{exporting ? "Preparing…" : "↓ PDF"}</button>
      </div>
    </div>
    {error && <div className="error-banner" role="alert">{error}</div>}
    <div className="network-view-tabs" role="tablist" aria-label="Network plan view">
      <button type="button" role="tab" aria-selected={view === "racks"} className={view === "racks" ? "active" : ""} onClick={() => setView("racks")}>Rack elevations <span>{design.racks.length}</span></button>
      <button type="button" role="tab" aria-selected={view === "stacking"} className={view === "stacking" ? "active" : ""} onClick={() => setView("stacking")}>Stacking plan <span>{design.floors.length}</span></button>
    </div>
    {view === "racks"
      ? <RackView design={design} canEdit={canEdit} rackId={rackId} onSelectRack={setRackId} update={update} />
      : <StackingView design={design} canEdit={canEdit} update={update} onOpenRack={id => { setRackId(id); setView("racks"); }} />}
    {canEdit && <p className="network-delete"><button type="button" className="danger-link" onClick={() => void removePlan()}>Delete this network plan</button></p>}
  </div>;
}

// ---------- Rack elevations ----------

function RackView({ design, canEdit, rackId, onSelectRack, update }: { design: NetworkDesign; canEdit: boolean; rackId: string; onSelectRack: (id: string) => void; update: (change: (current: NetworkDesign) => NetworkDesign) => void }) {
  const rack = design.racks.find(item => item.id === rackId) || design.racks[0] || null;
  const [deviceId, setDeviceId] = useState("");
  const [face, setFace] = useState<Face>("FRONT");
  const [message, setMessage] = useState("");
  const devices = useMemo(() => rack ? design.devices.filter(device => device.rackId === rack.id) : [], [design.devices, rack]);
  const selected = devices.find(device => device.id === deviceId) || null;
  const summary = rack ? rackSummary(rack, design.devices) : null;

  function addRack() {
    // The first rack on a project gets a default floor and MDF so it has a home on the stacking plan.
    const floor = design.floors[0] || { id: newId(), name: "Level 1" };
    const room: Room = (rack && design.rooms.find(item => item.id === rack.roomId)) || design.rooms[0] || { id: newId(), floorId: floor.id, name: "MDF", kind: "MDF", notes: "" };
    const created: Rack = { id: newId(), roomId: room.id, name: `Rack ${String.fromCharCode(65 + design.racks.filter(item => item.roomId === room.id).length % 26)}`, kind: "FOUR_POST", heightU: 42, notes: "" };
    update(current => ({
      ...current,
      floors: current.floors.some(item => item.id === room.floorId) ? current.floors : [...current.floors, floor],
      rooms: current.rooms.some(item => item.id === room.id) ? current.rooms : [...current.rooms, room],
      racks: [...current.racks, created],
    }));
    onSelectRack(created.id); setDeviceId(""); setMessage("");
  }

  function setRack(changes: Partial<Rack>) { if (rack) update(current => ({ ...current, racks: current.racks.map(item => item.id === rack.id ? { ...item, ...changes } : item) })); }
  function setDevice(id: string, changes: Partial<RackDevice>) {
    const device = devices.find(item => item.id === id);
    if (!device || !rack) return false;
    const problem = placementProblem(rack, devices, { ...device, ...changes });
    if (problem && ("positionU" in changes || "heightU" in changes || "face" in changes || "fullDepth" in changes)) { setMessage(problem); return false; }
    setMessage("");
    update(current => ({ ...current, devices: current.devices.map(item => item.id === id ? { ...item, ...changes } : item) }));
    return true;
  }
  function addDevice(template: typeof RACK_LIBRARY[number] | null) {
    if (!rack) return;
    const heightU = template?.heightU ?? 1, fullDepth = template?.fullDepth ?? false;
    const positionU = findSlot(rack, devices, heightU, face, fullDepth);
    if (positionU == null) { setMessage(`No ${heightU}U space is free on the ${face.toLowerCase()} of ${rack.name}.`); return; }
    const device: RackDevice = { id: newId(), rackId: rack.id, name: template?.name || "Custom device", category: template?.category || "OTHER", manufacturer: "", model: "", positionU, heightU, face, fullDepth, ports: template?.ports ?? 0, powerWatts: template?.powerWatts ?? 0, poeBudgetWatts: template?.poeBudgetWatts ?? 0, weightLbs: template?.weightLbs ?? 0, notes: "" };
    update(current => ({ ...current, devices: [...current.devices, device] }));
    setDeviceId(device.id); setMessage("");
  }

  return <div className="rack-layout">
    <aside className="panel rack-list">
      <div className="panel-head"><div><h2>Racks</h2><p>Grouped by room. Rooms and floors are edited on the stacking plan.</p></div></div>
      {design.floors.map(floor => <div key={floor.id} className="rack-list-floor"><b>{floor.name}</b>
        {design.rooms.filter(room => room.floorId === floor.id).map(room => <div key={room.id} className="rack-list-room"><span>{roomLabel(room)}</span>
          {design.racks.filter(item => item.roomId === room.id).map(item => { const itemSummary = rackSummary(item, design.devices); return <button type="button" key={item.id} className={item.id === rack?.id ? "active" : ""} onClick={() => { onSelectRack(item.id); setDeviceId(""); setMessage(""); }}><span>{item.name}</span><small>{item.heightU}U · {itemSummary.percentUsed}% used{itemSummary.problems.length ? " · ⚠" : ""}</small></button>; })}
        </div>)}
      </div>)}
      {!design.racks.length && <p className="rack-empty">No racks yet.</p>}
      {canEdit && <div className="rack-list-actions"><button type="button" className="action-button" onClick={addRack}>＋ Add rack</button></div>}
    </aside>

    {rack && summary ? <div className="rack-main">
      <section className="panel">
        <div className="panel-head rack-head">
          {canEdit ? <div className="rack-fields">
            <label className="form-field"><span>Rack name</span><input value={rack.name} maxLength={60} onChange={event => setRack({ name: event.target.value })} /></label>
            <label className="form-field"><span>Room</span><select value={rack.roomId} onChange={event => setRack({ roomId: event.target.value })}>{design.floors.map(floor => <optgroup key={floor.id} label={floor.name}>{design.rooms.filter(room => room.floorId === floor.id).map(room => <option key={room.id} value={room.id}>{roomLabel(room)}</option>)}</optgroup>)}</select></label>
            <label className="form-field"><span>Type</span><select value={rack.kind} onChange={event => setRack({ kind: event.target.value as Rack["kind"] })}>{RACK_KINDS.map(kind => <option key={kind.id} value={kind.id}>{kind.label}</option>)}</select></label>
            <label className="form-field"><span>Height</span><select value={rack.heightU} onChange={event => { const heightU = Number(event.target.value); const tooHigh = devices.filter(device => device.positionU + device.heightU - 1 > heightU); if (tooHigh.length) { setMessage(`Move ${tooHigh.map(device => device.name).join(", ")} below U${heightU + 1} first.`); return; } setRack({ heightU }); }}>{[...new Set([...RACK_HEIGHTS, rack.heightU])].sort((a, b) => a - b).map(height => <option key={height} value={height}>{height}U</option>)}</select></label>
          </div> : <div><h2>{rack.name}</h2><p>{roomLabel(design.rooms.find(room => room.id === rack.roomId)!)} · {rack.heightU}U {RACK_KINDS.find(kind => kind.id === rack.kind)!.label.toLowerCase()}</p></div>}
          {canEdit && <button type="button" className="danger-link" onClick={() => { if (confirm(`Delete ${rack.name} and its ${devices.length} devices?`)) { update(current => removeFromDesign(current, { rackId: rack.id })); onSelectRack(""); } }}>Delete rack</button>}
        </div>
        <div className="report-summary rack-summary">
          <div><span>Space used</span><strong>{summary.usedU}U / {rack.heightU}U</strong><small>{summary.freeU}U free · {summary.percentUsed}%</small></div>
          <div><span>Power draw</span><strong>{summary.powerWatts.toLocaleString()} W</strong><small>{Math.round(summary.powerWatts / 120 * 10) / 10} A at 120 V</small></div>
          <div><span>PoE budget</span><strong>{summary.poeBudgetWatts.toLocaleString()} W</strong></div>
          <div><span>Ports</span><strong>{summary.patchPorts} patch / {summary.switchPorts} switch</strong>{summary.patchPorts > summary.switchPorts && <small className="rack-warn">More patch ports than switch ports</small>}</div>
        </div>
        {(message || summary.problems.length > 0) && <ul className="rack-problems" role="alert">{message && <li>{message}</li>}{summary.problems.map(problem => <li key={problem}>{problem}</li>)}</ul>}
        <div className="rack-elevations">
          {(["FRONT", "REAR"] as Face[]).map(side => <RackElevation key={side} rack={rack} devices={devices} face={side} selectedId={selected?.id || ""} editable={canEdit} onSelect={id => { setDeviceId(id); setFace(side); setMessage(""); }} onMove={(id, positionU) => setDevice(id, { positionU })} />)}
        </div>
      </section>
    </div> : <div className="panel rack-main"><div className="panel-empty"><b>No rack selected</b>{canEdit ? "Add a rack to start an elevation. A Level 1 MDF is created for the first rack, and you can rename it on the stacking plan." : "No racks have been designed for this project yet."}</div></div>}

    {rack && <aside className="rack-side">
      {selected ? <section className="panel">
        <div className="panel-head"><div><h2>{canEdit ? "Edit equipment" : selected.name}</h2><p>U{selected.positionU}{selected.heightU > 1 ? `–U${selected.positionU + selected.heightU - 1}` : ""} · {selected.face === "FRONT" ? "front" : "rear"}{selected.fullDepth ? " · full depth" : ""}</p></div><button type="button" className="icon-button" aria-label="Close" onClick={() => setDeviceId("")}>×</button></div>
        {canEdit ? <div className="rack-device-form">
          <label className="form-field full"><span>Name / label</span><input value={selected.name} maxLength={80} onChange={event => setDevice(selected.id, { name: event.target.value })} /></label>
          <label className="form-field"><span>Manufacturer</span><input value={selected.manufacturer} maxLength={80} onChange={event => setDevice(selected.id, { manufacturer: event.target.value })} /></label>
          <label className="form-field"><span>Model</span><input value={selected.model} maxLength={120} onChange={event => setDevice(selected.id, { model: event.target.value })} /></label>
          <label className="form-field"><span>Type</span><select value={selected.category} onChange={event => setDevice(selected.id, { category: event.target.value as RackDevice["category"] })}>{CATEGORIES.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
          <label className="form-field"><span>Bottom U</span><input type="number" min={1} max={rack.heightU} value={selected.positionU} onChange={event => setDevice(selected.id, { positionU: Number(event.target.value) || 1 })} /></label>
          <label className="form-field"><span>Height (U)</span><input type="number" min={1} max={20} value={selected.heightU} onChange={event => setDevice(selected.id, { heightU: Math.max(1, Number(event.target.value) || 1) })} /></label>
          <label className="form-field"><span>Mounted on</span><select value={selected.face} onChange={event => setDevice(selected.id, { face: event.target.value as Face })}><option value="FRONT">Front</option><option value="REAR">Rear</option></select></label>
          <label className="price-book-check full"><input type="checkbox" checked={selected.fullDepth} onChange={event => setDevice(selected.id, { fullDepth: event.target.checked })} /> Full depth (blocks front and rear)</label>
          <label className="form-field"><span>Ports</span><input type="number" min={0} value={selected.ports} onChange={event => setDevice(selected.id, { ports: Math.max(0, Math.round(Number(event.target.value) || 0)) })} /></label>
          <label className="form-field"><span>Power draw (W)</span><input type="number" min={0} value={selected.powerWatts} onChange={event => setDevice(selected.id, { powerWatts: Math.max(0, Number(event.target.value) || 0) })} /></label>
          <label className="form-field"><span>PoE budget (W)</span><input type="number" min={0} value={selected.poeBudgetWatts} onChange={event => setDevice(selected.id, { poeBudgetWatts: Math.max(0, Number(event.target.value) || 0) })} /></label>
          <label className="form-field"><span>Weight (lb)</span><input type="number" min={0} value={selected.weightLbs} onChange={event => setDevice(selected.id, { weightLbs: Math.max(0, Number(event.target.value) || 0) })} /></label>
          <label className="form-field full"><span>Notes</span><textarea rows={2} value={selected.notes} onChange={event => setDevice(selected.id, { notes: event.target.value })} /></label>
          <div className="rack-device-actions full">
            <button type="button" className="print-duplicate" onClick={() => setDevice(selected.id, { positionU: selected.positionU + 1 })}>Move up 1U</button>
            <button type="button" className="print-duplicate" onClick={() => setDevice(selected.id, { positionU: selected.positionU - 1 })}>Move down 1U</button>
            <button type="button" className="print-duplicate" onClick={() => { const copy = { ...selected, id: newId(), positionU: findSlot(rack, devices, selected.heightU, selected.face, selected.fullDepth) ?? 0 }; if (!copy.positionU) { setMessage("No free space for a copy."); return; } update(current => ({ ...current, devices: [...current.devices, copy] })); setDeviceId(copy.id); }}>Duplicate</button>
            <button type="button" className="danger-link" onClick={() => { update(current => ({ ...current, devices: current.devices.filter(item => item.id !== selected.id) })); setDeviceId(""); }}>Remove</button>
          </div>
        </div> : <div className="rack-device-readonly">{[selected.manufacturer, selected.model].filter(Boolean).join(" ") || "No model specified"}{selected.ports ? ` · ${selected.ports} ports` : ""}{selected.notes && <p>{selected.notes}</p>}</div>}
      </section> : canEdit && <section className="panel">
        <div className="panel-head"><div><h2>Add equipment</h2><p>Placed in the highest free space on the {face === "FRONT" ? "front" : "rear"}. Drag in the elevation to move it.</p></div></div>
        <div className="rack-face-toggle" role="group" aria-label="Add to face"><button type="button" className={face === "FRONT" ? "active" : ""} onClick={() => setFace("FRONT")}>Front</button><button type="button" className={face === "REAR" ? "active" : ""} onClick={() => setFace("REAR")}>Rear</button></div>
        <div className="rack-library">{RACK_LIBRARY.map(item => <button type="button" key={item.key} onClick={() => addDevice(item)}><i style={{ background: categoryColor(item.category) }} /><span>{item.name}</span><em>{item.heightU}U</em></button>)}<button type="button" onClick={() => addDevice(null)}><i style={{ background: categoryColor("OTHER") }} /><span>Custom device</span><em>1U</em></button></div>
      </section>}
    </aside>}
  </div>;
}

function RackElevation({ rack, devices, face, selectedId, editable, onSelect, onMove }: { rack: Rack; devices: RackDevice[]; face: Face; selectedId: string; editable: boolean; onSelect: (id: string) => void; onMove: (id: string, positionU: number) => boolean }) {
  const [drag, setDrag] = useState<{ id: string; startY: number; startU: number; positionU: number } | null>(null);
  const railWidth = 26, bodyWidth = 230, width = railWidth * 2 + bodyWidth, height = rack.heightU * U_PX + 24;
  const yFor = (positionU: number, heightU: number) => 12 + (rack.heightU - (positionU + heightU - 1)) * U_PX;
  const visible = devices.filter(device => device.face === face || device.fullDepth);

  function start(event: ReactPointerEvent<SVGGElement>, device: RackDevice) {
    onSelect(device.id);
    if (!editable || (device.face !== face && device.fullDepth)) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    setDrag({ id: device.id, startY: event.clientY, startU: device.positionU, positionU: device.positionU });
  }
  function move(event: ReactPointerEvent<SVGGElement>) {
    if (!drag) return;
    const svg = event.currentTarget.ownerSVGElement!;
    const scale = svg.viewBox.baseVal.height / svg.getBoundingClientRect().height;
    const positionU = Math.max(1, Math.min(rack.heightU, drag.startU - Math.round((event.clientY - drag.startY) * scale / U_PX)));
    if (positionU !== drag.positionU) setDrag({ ...drag, positionU });
  }
  function end() { if (drag && drag.positionU !== drag.startU) onMove(drag.id, drag.positionU); setDrag(null); }

  return <figure className="rack-elevation">
    <figcaption>{face === "FRONT" ? "Front" : "Rear"}</figcaption>
    <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`${rack.name} ${face.toLowerCase()} elevation`}>
      <rect className="rack-frame" x={0.5} y={0.5} width={width - 1} height={height - 1} rx={4} />
      <rect className="rack-body" x={railWidth} y={12} width={bodyWidth} height={rack.heightU * U_PX} />
      {Array.from({ length: rack.heightU }, (_, index) => { const unit = rack.heightU - index, y = 12 + index * U_PX; return <g key={unit}><line className="rack-u-line" x1={railWidth} x2={railWidth + bodyWidth} y1={y} y2={y} /><text className="rack-u-label" x={railWidth / 2} y={y + U_PX / 2 + 3.5} textAnchor="middle">{unit}</text><text className="rack-u-label" x={width - railWidth / 2} y={y + U_PX / 2 + 3.5} textAnchor="middle">{unit}</text></g>; })}
      {visible.map(device => {
        const positionU = drag?.id === device.id ? drag.positionU : device.positionU;
        const y = yFor(positionU, device.heightU), h = device.heightU * U_PX;
        const fromOtherSide = device.face !== face;
        const invalid = drag?.id === device.id && placementProblem(rack, devices, { ...device, positionU }) !== null;
        return <g key={device.id} className={`rack-device${device.id === selectedId ? " selected" : ""}${fromOtherSide ? " other-side" : ""}${invalid ? " invalid" : ""}${editable && !fromOtherSide ? " draggable" : ""}`} onPointerDown={event => start(event, device)} onPointerMove={move} onPointerUp={end} onPointerCancel={() => setDrag(null)}>
          <rect x={railWidth + 2} y={y + 1} width={bodyWidth - 4} height={h - 2} rx={2} fill={fromOtherSide ? undefined : categoryColor(device.category)} />
          <text x={railWidth + 10} y={y + Math.min(h, U_PX) / 2 + 4} fill={fromOtherSide ? undefined : "#fff"}>{fit(fromOtherSide ? `${device.name} (${device.face === "FRONT" ? "front" : "rear"})` : `${device.name}${device.model ? ` · ${device.model}` : ""}`)}</text>
          <title>{`${device.name} — U${positionU}${device.heightU > 1 ? `–U${positionU + device.heightU - 1}` : ""}`}</title>
        </g>;
      })}
    </svg>
  </figure>;
}

// ---------- Stacking plan ----------

function StackingView({ design, canEdit, update, onOpenRack }: { design: NetworkDesign; canEdit: boolean; update: (change: (current: NetworkDesign) => NetworkDesign) => void; onOpenRack: (id: string) => void }) {
  const layout = useMemo(() => stackingLayout(design), [design]);
  const totals = useMemo(() => backboneTotals(design.links), [design.links]);
  const bom = useMemo(() => rackBillOfMaterials(design), [design]);
  const setFloor = (id: string, name: string) => update(current => ({ ...current, floors: current.floors.map(floor => floor.id === id ? { ...floor, name } : floor) }));
  const moveFloor = (index: number, offset: number) => update(current => { const floors = [...current.floors]; const [floor] = floors.splice(index, 1); floors.splice(index + offset, 0, floor); return { ...current, floors }; });
  const setRoom = (id: string, changes: Partial<Room>) => update(current => ({ ...current, rooms: current.rooms.map(room => room.id === id ? { ...room, ...changes } : room) }));
  const setLink = (id: string, changes: Partial<BackboneLink>) => update(current => ({ ...current, links: current.links.map(link => link.id === id ? { ...link, ...changes } : link) }));
  const roomOptions = design.floors.map(floor => <optgroup key={floor.id} label={floor.name}>{design.rooms.filter(room => room.floorId === floor.id).map(room => <option key={room.id} value={room.id}>{roomLabel(room)}</option>)}</optgroup>);

  return <div className="stacking-layout">
    <section className="panel">
      <div className="panel-head"><div><h2>Stacking plan</h2><p>Floors top to bottom, telecom rooms on each floor, and the backbone between them. Click a room to open its first rack.</p></div></div>
      {design.floors.length ? <div className="stacking-diagram"><svg viewBox={`0 0 ${layout.width} ${layout.height}`} width={layout.width} height={layout.height} role="img" aria-label="Building stacking plan">
        {layout.floors.map((floor, index) => <g key={floor.id}><rect className={`stack-floor${index % 2 ? " alt" : ""}`} x={0} y={floor.y} width={layout.width} height={floor.height} /><text className="stack-floor-label" x={16} y={floor.y + floor.height / 2 + 5}>{floor.name}</text></g>)}
        {layout.links.map(link => <g key={link.id}><polyline className="stack-link" points={link.points.map(point => point.join(",")).join(" ")} stroke={link.color} /></g>)}
        {layout.rooms.map(room => { const rack = design.racks.find(item => item.roomId === room.id); return <g key={room.id} className={`stack-room kind-${room.kind.toLowerCase()}${rack ? " clickable" : ""}`} onClick={() => rack && onOpenRack(rack.id)}><rect x={room.x} y={room.y} width={room.width} height={room.height} rx={6} /><text x={room.x + room.width / 2} y={room.y + 23} textAnchor="middle" className="stack-room-name">{room.label}</text><text x={room.x + room.width / 2} y={room.y + 40} textAnchor="middle" className="stack-room-meta">{room.racks} {room.racks === 1 ? "rack" : "racks"}</text></g>; })}
        {layout.links.map(link => <text key={`${link.id}-label`} className="stack-link-label" x={link.labelAt[0] + 6} y={link.labelAt[1] - 4}>{link.label}</text>)}
      </svg></div> : <div className="panel-empty"><b>No floors yet</b>{canEdit ? "Add the building's floors below, then the MDF and IDF rooms on each." : "No stacking plan has been drawn for this project yet."}</div>}
      {!!totals.length && <div className="stacking-totals">{totals.map(total => <span key={total.media}><i style={{ background: MEDIA.find(item => item.id === total.media)!.color }} /><b>{total.label}</b> {total.runs} {total.runs === 1 ? "run" : "runs"} · {total.cables} {total.cables === 1 ? "cable" : "cables"}{total.strands ? ` · ${total.strands} ${total.unit}` : ""}</span>)}</div>}
    </section>

    {canEdit && <div className="stacking-editors">
      <section className="panel">
        <div className="panel-head"><div><h2>Floors &amp; rooms</h2><p>List floors from the top of the building down.</p></div><button type="button" className="action-button secondary" onClick={() => update(current => ({ ...current, floors: [{ id: newId(), name: `Level ${current.floors.length + 1}` }, ...current.floors] }))}>＋ Floor on top</button></div>
        <div className="stacking-floors">{design.floors.map((floor, index) => <div key={floor.id} className="stacking-floor">
          <div className="stacking-row"><input aria-label="Floor name" value={floor.name} maxLength={60} onChange={event => setFloor(floor.id, event.target.value)} /><button type="button" className="icon-button" aria-label="Move floor up" disabled={index === 0} onClick={() => moveFloor(index, -1)}>↑</button><button type="button" className="icon-button" aria-label="Move floor down" disabled={index === design.floors.length - 1} onClick={() => moveFloor(index, 1)}>↓</button><button type="button" className="danger-link" onClick={() => { const rooms = design.rooms.filter(room => room.floorId === floor.id).length; if (!rooms || confirm(`Delete ${floor.name} with its ${rooms} rooms and their racks?`)) update(current => removeFromDesign(current, { floorId: floor.id })); }}>Delete</button></div>
          {design.rooms.filter(room => room.floorId === floor.id).map(room => <div key={room.id} className="stacking-row stacking-room-row"><input aria-label="Room name" value={room.name} maxLength={60} onChange={event => setRoom(room.id, { name: event.target.value })} /><select aria-label="Room type" value={room.kind} onChange={event => setRoom(room.id, { kind: event.target.value as Room["kind"] })}>{ROOM_KINDS.map(kind => <option key={kind.id} value={kind.id}>{kind.label}</option>)}</select><select aria-label="Floor" value={room.floorId} onChange={event => setRoom(room.id, { floorId: event.target.value })}>{design.floors.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select><button type="button" className="danger-link" onClick={() => { const racks = design.racks.filter(rack => rack.roomId === room.id).length; if (!racks || confirm(`Delete ${room.name} and its ${racks} racks?`)) update(current => removeFromDesign(current, { roomId: room.id })); }}>Delete</button></div>)}
          <button type="button" className="print-duplicate" onClick={() => update(current => ({ ...current, rooms: [...current.rooms, { id: newId(), floorId: floor.id, name: current.rooms.some(room => room.kind === "MDF") ? `IDF-${current.rooms.filter(room => room.kind === "IDF").length + 1}` : "MDF", kind: current.rooms.some(room => room.kind === "MDF") ? "IDF" : "MDF", notes: "" }] }))}>＋ Room on {floor.name}</button>
        </div>)}
        {!design.floors.length && <button type="button" className="action-button" style={{ margin: 16 }} onClick={() => update(current => ({ ...current, floors: [{ id: newId(), name: "Level 1" }] }))}>＋ Add first floor</button>}</div>
      </section>

      <section className="panel">
        <div className="panel-head"><div><h2>Backbone runs</h2><p>Fiber and copper between rooms. Strands or pairs are per cable.</p></div><button type="button" className="action-button secondary" disabled={design.rooms.length < 2} onClick={() => { const mdf = design.rooms.find(room => room.kind === "MDF") || design.rooms[0]; const other = design.rooms.find(room => room.id !== mdf.id && !design.links.some(link => link.fromRoomId === mdf.id && link.toRoomId === room.id)) || design.rooms.find(room => room.id !== mdf.id)!; update(current => ({ ...current, links: [...current.links, { id: newId(), fromRoomId: mdf.id, toRoomId: other.id, media: "OM4", strands: 12, cables: 1, label: "", notes: "" }] })); }}>＋ Add run</button></div>
        {design.links.length ? <div className="report-table-wrap"><table className="report-table backbone-table"><thead><tr><th>From</th><th>To</th><th>Media</th><th className="numeric">Strands / pairs</th><th className="numeric">Cables</th><th>Label</th><th><span className="sr-only">Actions</span></th></tr></thead><tbody>
          {design.links.map(link => { const unit = MEDIA.find(item => item.id === link.media)!.unit; return <tr key={link.id}>
            <td><select aria-label="From room" value={link.fromRoomId} onChange={event => event.target.value !== link.toRoomId && setLink(link.id, { fromRoomId: event.target.value })}>{roomOptions}</select></td>
            <td><select aria-label="To room" value={link.toRoomId} onChange={event => event.target.value !== link.fromRoomId && setLink(link.id, { toRoomId: event.target.value })}>{roomOptions}</select></td>
            <td><select aria-label="Media" value={link.media} onChange={event => setLink(link.id, { media: event.target.value as BackboneLink["media"] })}>{MEDIA.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select></td>
            <td className="numeric">{unit === "cables" ? "—" : <input aria-label="Strands or pairs per cable" type="number" min={0} value={link.strands} onChange={event => setLink(link.id, { strands: Math.max(0, Math.round(Number(event.target.value) || 0)) })} />}</td>
            <td className="numeric"><input aria-label="Cable count" type="number" min={1} value={link.cables} onChange={event => setLink(link.id, { cables: Math.max(1, Math.round(Number(event.target.value) || 1)) })} /></td>
            <td><input aria-label="Label" value={link.label} maxLength={80} placeholder="e.g. FB-201" onChange={event => setLink(link.id, { label: event.target.value })} /></td>
            <td><button type="button" className="danger-link" onClick={() => update(current => ({ ...current, links: current.links.filter(item => item.id !== link.id) }))}>Remove</button></td>
          </tr>; })}
        </tbody></table></div> : <div className="panel-empty">{design.rooms.length < 2 ? "Add at least two rooms to draw backbone runs." : "No backbone runs yet."}</div>}
      </section>
    </div>}

    {!!bom.length && <section className="panel">
      <div className="panel-head"><div><h2>Rack equipment list</h2><p>All racks and rack-mounted equipment on this project.</p></div></div>
      <div className="report-table-wrap"><table className="report-table"><thead><tr><th>Item</th><th>Manufacturer</th><th>Model</th><th className="numeric">Qty</th></tr></thead><tbody>{bom.map(row => <tr key={`${row.category}|${row.name}|${row.model}`}><td>{row.name}</td><td>{row.manufacturer || "—"}</td><td>{row.model || "—"}</td><td className="numeric"><b>{row.quantity}</b></td></tr>)}</tbody></table></div>
    </section>}
  </div>;
}
