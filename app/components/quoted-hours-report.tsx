"use client";
import { useState, type FormEvent } from "react";
import Link from "next/link";
type PrintHours = { id: string; name: string; quotedHours?: number | null };
export function QuotedHoursReport({ projectId, prints, editable, onSaved }: { projectId: string; prints: PrintHours[]; editable: boolean; onSaved: (id: string, hours: number | null, updatedAt: number) => void }) {
  const total = prints.reduce((sum, print) => sum + (print.quotedHours ?? 0), 0);
  const missing = prints.filter(print => print.quotedHours == null).length;
  return <section className="panel report-panel wire-report">
    <div className="panel-head"><div><h2>Quoted hours by print</h2><p>Enter the total labor hours quoted for each print. Saved hours are included in the report PDF.</p></div><strong>{total.toLocaleString(undefined, {maximumFractionDigits:2})} hours total</strong></div>
    {!!missing && <p className="wire-report-note">{missing} {missing === 1 ? "print has" : "prints have"} no quoted hours entered yet.</p>}
    {prints.length ? <div className="report-table-wrap"><table className="report-table"><thead><tr><th>Print</th><th>Quoted labor hours</th></tr></thead><tbody>{prints.map(print => <tr key={print.id}><td><Link href={`/projects/${projectId}/prints/${print.id}`}>{print.name}</Link></td><td>{editable ? <HoursInput key={`${print.id}:${print.quotedHours}`} projectId={projectId} print={print} onSaved={onSaved} /> : print.quotedHours == null ? "Not entered" : `${print.quotedHours} hours`}</td></tr>)}</tbody></table></div> : <div className="panel-empty">Add a print to enter quoted hours.</div>}
  </section>;
}
function HoursInput({ projectId, print, onSaved }: { projectId: string; print: PrintHours; onSaved: (id: string, hours: number | null, updatedAt: number) => void }) {
  const [value, setValue] = useState(print.quotedHours == null ? "" : String(print.quotedHours));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const dirty = value !== (print.quotedHours == null ? "" : String(print.quotedHours));
  async function submit(event: FormEvent) {
    event.preventDefault(); if (saving || !dirty) return;
    setSaving(true); setError("");
    try {
      const response = await fetch(`/api/projects/${projectId}/prints/${print.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ quotedHours: value === "" ? null : Number(value) }) });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Hours could not be saved.");
      onSaved(print.id, payload.print.quotedHours, payload.updatedAt);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Hours could not be saved."); }
    finally { setSaving(false); }
  }
  return <form onSubmit={submit} className="quoted-hours-form"><input type="number" min="0" max="100000" step="0.01" placeholder="Not entered" aria-label={`Quoted hours for ${print.name}`} value={value} disabled={saving} onChange={event => setValue(event.target.value)} /><button type="submit" className="print-duplicate" disabled={saving || !dirty}>{saving ? "Saving…" : "Save"}</button>{dirty && <small>Unsaved</small>}{error && <p role="alert">{error}</p>}</form>;
}
