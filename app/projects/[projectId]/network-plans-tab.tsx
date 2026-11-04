"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";

type PlanSummary = { id: string; name: string; updatedAt: number; floors: number; rooms: number; racks: number; devices: number; links: number; problems: number };

/** The project's network plans, listed and added like prints. */
export function NetworkPlansTab({ projectId, onCount }: { projectId: string; onCount?: (count: number) => void }) {
  const [plans, setPlans] = useState<PlanSummary[] | null>(null);
  const [canEdit, setCanEdit] = useState(false);
  const [error, setError] = useState("");
  const [adding, setAdding] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const response = await fetch(`/api/projects/${projectId}/network-plans`, { cache: "no-store" });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || "Network plans could not be loaded.");
        if (!cancelled) { setPlans(payload.plans); setCanEdit(payload.canEdit); onCount?.(payload.plans.length); }
      } catch (cause) { if (!cancelled) setError(cause instanceof Error ? cause.message : "Network plans could not be loaded."); }
    })();
    return () => { cancelled = true; };
  }, [projectId, onCount]);

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setSaving(true); setError("");
    try {
      const response = await fetch(`/api/projects/${projectId}/network-plans`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: new FormData(event.currentTarget).get("name") }) });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "The network plan could not be added.");
      window.location.assign(`/projects/${projectId}/network/${payload.plan.id}`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The network plan could not be added."); setSaving(false); }
  }

  const describe = (plan: PlanSummary) => [`${plan.racks} ${plan.racks === 1 ? "rack" : "racks"}`, `${plan.devices} rack items`, `${plan.floors} ${plan.floors === 1 ? "floor" : "floors"}`, `${plan.rooms} ${plan.rooms === 1 ? "room" : "rooms"}`, `${plan.links} backbone ${plan.links === 1 ? "run" : "runs"}`].join(" · ");
  return <section className="panel">
    <div className="panel-head"><div><h2>Network plans</h2><p>Rack elevations and building stacking plans for this job. Technicians can open them in the field.</p></div>{canEdit && !adding && <button type="button" className="action-button secondary" onClick={() => setAdding(true)}>Add network plan</button>}</div>
    {error && <div className="error-banner" role="alert" style={{ margin: 16 }}>{error}</div>}
    {adding && <form className="network-plan-add" onSubmit={add}><label className="form-field"><span>Plan name</span><input name="name" autoFocus maxLength={80} placeholder="e.g. Main building, Warehouse, Phase 2" defaultValue={plans?.length ? "" : "Main building"} /></label><button className="action-button" disabled={saving}>{saving ? "Adding…" : "Add and open"}</button><button type="button" className="action-button secondary" onClick={() => setAdding(false)}>Cancel</button></form>}
    {!plans ? !error && <div className="loading-line" /> : plans.length ? <div className="print-list">{plans.map(plan => <div className="print-row" key={plan.id}>
      <div className="file-icon network-file-icon">RACK</div>
      <div><strong>{plan.name}</strong><span>{describe(plan)}{plan.problems ? ` · ⚠ ${plan.problems} rack ${plan.problems === 1 ? "conflict" : "conflicts"}` : ""}</span></div>
      <div><Link className="print-open" href={`/projects/${projectId}/network/${plan.id}`}>Open plan</Link><span>Updated {new Date(plan.updatedAt).toLocaleDateString()}</span></div>
    </div>)}</div> : <div className="panel-empty"><b>No network plans yet</b>{canEdit ? "Add a network plan to lay out racks and the building's MDF/IDF stacking plan." : "No network plans have been added to this job yet."}</div>}
  </section>;
}
