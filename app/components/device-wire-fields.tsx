"use client";
import { roundedWireFeet, emptyWire, validWire, wireFeet, WIRE_TYPES, type DeviceWire } from "@/app/lib/wire-estimate";
export function DeviceWireFields({ value, onChange, quantity = 1, measuredRuns = [] }: { value?: DeviceWire; quantity?: number; onChange: (value: DeviceWire) => void; measuredRuns?: { id: string; name: string; feet: number }[] }) {
  const wire = validWire(value) ? value : emptyWire();
  const update = (changes: Partial<DeviceWire>) => onChange({ ...wire, ...changes });
  return <details className="device-details wire-device-fields"><summary>Wire estimate</summary>
    <label><input type="checkbox" checked={!!wire.excluded} onChange={e => update({ excluded: e.target.checked })} /> No cable required</label>
    {!wire.excluded && <>
      <label>Wire type<input list="device-wire-types" maxLength={80} placeholder="Choose or enter a wire type" value={wire.type} onChange={e => update({ type: e.target.value })} /></label>
      <datalist id="device-wire-types">{WIRE_TYPES.map(type => <option key={type} value={type} />)}</datalist>
      <label>Length per run per item (ft)<input type="number" min="0" max="100000" step="0.1" placeholder="Enter cable route length" value={wire.lengthFeet ?? ""} onChange={e => update({ lengthFeet: e.target.value === "" ? null : Math.min(100000, Math.max(0, Number(e.target.value))) })} /></label>
      {!!measuredRuns.length && <label>Use measured run<select value="" onChange={e => { const run = measuredRuns.find(run => run.id === e.target.value); if (run) update({ lengthFeet: Math.round(run.feet * 10) / 10 }); }}><option value="">Copy a measured length…</option>{measuredRuns.map(run => <option key={run.id} value={run.id}>{run.name} · {run.feet.toFixed(1)} ft</option>)}</select><small>Copies base length only; add risers and service loops as needed.</small></label>}
      <div className="device-popover-row"><label>Cable runs<input type="number" min="1" max="100" step="1" value={wire.runs} onChange={e => update({ runs: Math.min(100, Math.max(1, Math.floor(Number(e.target.value)))) })} /></label><label>Overage %<input type="number" min="0" max="100" step="1" value={wire.overagePercent} onChange={e => update({ overagePercent: Math.min(100, Math.max(0, Number(e.target.value))) })} /></label></div>
      <p>{wire.type.trim() && wire.lengthFeet ? `${roundedWireFeet(wireFeet(wire).total * quantity).toLocaleString()} ft including overage` : "Select wire type and enter length to include this device in the estimate."}</p>
      <small>Length × cable runs × quantity × (1 + overage / 100). Saves with device info.</small>
    </>}
  </details>;
}
