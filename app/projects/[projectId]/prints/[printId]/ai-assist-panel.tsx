"use client";
import { useMemo, useState } from "react";
import { deviceTypes } from "@/app/lib/device-catalog";
import { AI_DOCUMENT_ACCEPT, readDocumentForAi } from "@/app/lib/ai-document-text";
import { AI_MAX_DOCUMENTS, AI_MAX_IMAGES, type AiAssistResponse, type AiDocument, type AiImage, type AiPrintText, type AiSuggestion } from "@/app/lib/ai-takeoff";

type Source = { id: string; name: string; document?: AiDocument; image?: AiImage };
type PlanContext = { printText: AiPrintText[]; snapshot: AiImage | null };

export function AiAssistPanel({ projectId, printId, pageLabel, existingLabels, readPlan, onApply, onUndo, onClose }: {
  projectId: string;
  printId: string;
  pageLabel: string;
  existingLabels: string[];
  readPlan: () => Promise<PlanContext>;
  onApply: (suggestions: AiSuggestion[]) => string[];
  onUndo: (ids: string[]) => void;
  onClose: () => void;
}) {
  const [instructions, setInstructions] = useState("");
  const [sources, setSources] = useState<Source[]>([]);
  const [includePlan, setIncludePlan] = useState(true);
  const [reading, setReading] = useState(false);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<AiAssistResponse | null>(null);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [appliedIds, setAppliedIds] = useState<string[] | null>(null);
  const typeById = useMemo(() => new Map(deviceTypes.map(type => [type.id, type])), []);
  const canAsk = !working && !reading && (!!instructions.trim() || sources.length > 0 || includePlan);

  async function addFiles(files: FileList | null) {
    if (!files?.length) return;
    setError(""); setReading(true);
    const added: Source[] = [];
    const problems: string[] = [];
    for (const file of Array.from(files)) {
      try {
        const read = await readDocumentForAi(file);
        added.push({ id: crypto.randomUUID(), name: file.name, ...read });
      } catch (cause) { problems.push(cause instanceof Error ? cause.message : `${file.name} could not be read.`); }
    }
    const next = [...sources, ...added];
    const imageLimit = AI_MAX_IMAGES - 1; // one image slot is kept for the plan itself
    const documents = next.filter(item => item.document).slice(0, AI_MAX_DOCUMENTS);
    const images = next.filter(item => item.image).slice(0, imageLimit);
    if (documents.length + images.length < next.length) problems.push(`Up to ${AI_MAX_DOCUMENTS} documents and ${imageLimit} images can be read at once.`);
    setSources(next.filter(item => documents.includes(item) || images.includes(item)));
    if (problems.length) setError(problems.join(" "));
    setReading(false);
  }

  async function ask() {
    setWorking(true); setError("");
    try {
      const plan = includePlan ? await readPlan() : { printText: [], snapshot: null };
      const images = [...(plan.snapshot ? [plan.snapshot] : []), ...sources.flatMap(item => item.image ? [item.image] : [])].slice(0, AI_MAX_IMAGES);
      const response = await fetch(`/api/projects/${projectId}/prints/${printId}/ai-assist`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          instructions: instructions.trim(),
          documents: sources.flatMap(item => item.document ? [item.document] : []),
          images,
          printText: plan.printText,
          printSnapshot: !!plan.snapshot,
          existingLabels,
        }),
      });
      const data = await response.json().catch(() => ({})) as AiAssistResponse;
      if (!response.ok) throw new Error(data.error || "AI Assist could not finish. Try again.");
      if (!data.devices?.length) throw new Error(data.notes || "AI Assist did not find any devices to add. Add more detail or another document.");
      setResult(data); setSelected(new Set(data.devices.map((_, index) => index)));
    } catch (cause) { setError(cause instanceof Error ? cause.message : "AI Assist could not finish. Try again."); }
    finally { setWorking(false); }
  }

  function apply() {
    if (!result) return;
    const chosen = result.devices.filter((_, index) => selected.has(index));
    if (!chosen.length) return;
    setAppliedIds(onApply(chosen));
  }

  function toggle(index: number) {
    setSelected(current => { const next = new Set(current); if (next.has(index)) next.delete(index); else next.add(index); return next; });
  }

  const located = result ? result.devices.filter((device, index) => selected.has(index) && device.x !== null).length : 0;
  const chosenCount = selected.size;

  return <div className="custom-device-backdrop" role="presentation" onPointerDown={() => { if (!working) onClose(); }}>
    <div className="custom-device-dialog ai-assist-dialog" role="dialog" aria-modal="true" aria-labelledby="ai-assist-title" onPointerDown={event => event.stopPropagation()}>
      <div className="custom-device-heading"><div><p>AI ASSIST · {pageLabel}</p><h2 id="ai-assist-title">{appliedIds ? "Devices added" : result ? "Review suggested devices" : "Build this print with AI"}</h2></div><button type="button" aria-label="Close AI Assist" disabled={working} onClick={onClose}>×</button></div>

      {appliedIds ? <div className="ai-assist-body">
        <p className="ai-assist-done">Added {appliedIds.length} {appliedIds.length === 1 ? "device" : "devices"} to this page.{appliedIds.length > located ? " Devices without a location are lined up along the top of the plan — drag them into place." : ""} Review labels and positions before sending the print out.</p>
      </div> : result ? <div className="ai-assist-body">
        {result.notes && <p className="ai-assist-notes">{result.notes}</p>}
        <div className="ai-assist-summary"><span>{chosenCount} of {result.devices.length} selected · {located} placed on the plan · {chosenCount - located} to place by hand</span><button type="button" onClick={() => setSelected(chosenCount === result.devices.length ? new Set() : new Set(result.devices.map((_, index) => index)))}>{chosenCount === result.devices.length ? "Clear all" : "Select all"}</button></div>
        <ul className="ai-assist-results">{result.devices.map((device, index) => {
          const type = typeById.get(device.typeId);
          const subtype = type?.subtypes.find(item => item.id === device.subtypeId);
          return <li key={index}><label>
            <input type="checkbox" checked={selected.has(index)} onChange={() => toggle(index)} />
            <span className="ai-assist-tag">{device.label || type?.abbreviation || "DEV"}</span>
            <span className="ai-assist-device"><b>{subtype?.name || type?.name}{device.quantity > 1 ? ` × ${device.quantity}` : ""}</b><small>{[device.locationName, [device.manufacturer, device.model].filter(Boolean).join(" "), device.reason].filter(Boolean).join(" · ")}</small></span>
            <span className={`ai-assist-where ${device.x === null ? "manual" : ""}`}>{device.x === null ? "Place by hand" : "On plan"}</span>
          </label></li>;
        })}</ul>
      </div> : <div className="ai-assist-body">
        <label className="ai-assist-field">What should go on this print?
          <textarea value={instructions} maxLength={4000} rows={4} onChange={event => setInstructions(event.target.value)} placeholder="Example: Add a card reader, door contact and REX to every door in the hardware schedule. Put a dome camera in each corridor and a bullet camera at each exterior door." />
        </label>
        <label className="ai-assist-upload">
          <input type="file" multiple accept={AI_DOCUMENT_ACCEPT} disabled={reading || working} onChange={event => { void addFiles(event.target.files); event.target.value = ""; }} />
          <span>{reading ? "Reading documents…" : "⇪ Upload documents — schedules, device lists, scopes"}</span>
          <small>PDF, Word, Excel, CSV, text, or images. Device tags, room names and counts are pulled from them.</small>
        </label>
        {sources.length > 0 && <ul className="ai-assist-files">{sources.map(item => <li key={item.id}><span>{item.image ? "▣" : "▤"} {item.name}</span><button type="button" aria-label={`Remove ${item.name}`} onClick={() => setSources(current => current.filter(entry => entry.id !== item.id))}>×</button></li>)}</ul>}
        <label className="custom-fov-choice"><input type="checkbox" checked={includePlan} onChange={event => setIncludePlan(event.target.checked)} /> Read room names, door tags and labels already on this print to place devices</label>
      </div>}

      {error && <p className="ai-assist-error" role="alert">{error}</p>}
      <div className="custom-device-actions">
        {appliedIds ? <>
          <button type="button" onClick={() => { onUndo(appliedIds); setAppliedIds(null); }}>Undo</button>
          <button type="button" className="primary" onClick={onClose}>Done</button>
        </> : result ? <>
          <button type="button" onClick={() => { setResult(null); setError(""); }}>← Back</button>
          <button type="button" className="primary" disabled={!chosenCount} onClick={apply}>Add {chosenCount} {chosenCount === 1 ? "device" : "devices"} to print</button>
        </> : <>
          <button type="button" disabled={working} onClick={onClose}>Cancel</button>
          <button type="button" className="primary" disabled={!canAsk} onClick={() => void ask()}>{working ? "Reading the print…" : "Suggest devices"}</button>
        </>}
      </div>
    </div>
  </div>;
}
