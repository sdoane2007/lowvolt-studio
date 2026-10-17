"use client";

import { useCallback, useEffect, useState } from "react";
import { PAY_TYPES, PAY_TYPE_LABELS, PAY_TYPE_SHORT, hoursOf, type PayType, type TimeEntry } from "@/app/lib/time-tracking";

type Budget = { used: number; budget: number | null; percent: number | null; remaining: number | null; state: "none" | "ok" | "close" | "over"; source: "proposal" | "quoted" | null };

const pad = (value: number) => String(value).padStart(2, "0");
export const dateInput = (time: number) => { const date = new Date(time); return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`; };
export const timeInput = (time: number) => { const date = new Date(time); return `${pad(date.getHours())}:${pad(date.getMinutes())}`; };
/** Local date + clock time to milliseconds. An end time earlier than the start means the work ran past midnight. */
export function toTimes(date: string, start: string, end: string) {
  const startedAt = new Date(`${date}T${start}:00`).getTime();
  let endedAt = new Date(`${date}T${end}:00`).getTime();
  if (Number.isFinite(endedAt) && endedAt <= startedAt) endedAt += 86_400_000;
  return { startedAt, endedAt };
}
export const timeRange = (entry: Pick<TimeEntry, "startedAt" | "endedAt">) => `${new Date(entry.startedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}–${entry.endedAt ? new Date(entry.endedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "…"}`;
export const dayLabel = (time: number) => new Date(time).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });

/** Date, start, and end with a live hours preview. Used on jobs and on the timesheet. */
type TimeValue = { date: string; start: string; end: string; note: string; payType: PayType };
export function TimeFields({ value, onChange }: { value: TimeValue; onChange: (value: TimeValue) => void }) {
  const { startedAt, endedAt } = toTimes(value.date, value.start, value.end);
  const hours = Number.isFinite(startedAt) && Number.isFinite(endedAt) ? hoursOf(Math.round((endedAt - startedAt) / 60_000)) : 0;
  return <div className="time-fields">
    <label><span>Date</span><input type="date" value={value.date} max={dateInput(Date.now())} onChange={(event) => onChange({ ...value, date: event.target.value })} /></label>
    <label><span>Start</span><input type="time" value={value.start} onChange={(event) => onChange({ ...value, start: event.target.value })} /></label>
    <label><span>End</span><input type="time" value={value.end} onChange={(event) => onChange({ ...value, end: event.target.value })} /></label>
    <div className="time-hours"><span>Hours</span><b>{hours ? hours.toFixed(2) : "—"}</b></div>
    <div className="time-pay" role="radiogroup" aria-label="Pay type">{PAY_TYPES.map((type) => <button key={type} type="button" role="radio" aria-checked={value.payType === type} data-pay={type} onClick={() => onChange({ ...value, payType: type })}>{PAY_TYPE_LABELS[type]}</button>)}</div>
    <label className="time-note"><span>Note</span><input value={value.note} maxLength={300} placeholder="What was done (optional)" onChange={(event) => onChange({ ...value, note: event.target.value })} /></label>
  </div>;
}

export const blankTime = (): TimeValue => { const now = Date.now(); return { date: dateInput(now), start: "08:00", end: timeInput(now), note: "", payType: "REGULAR" }; };

async function send(url: string, method: string, body?: unknown) {
  const response = await fetch(url, { method, headers: body ? { "content-type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || "The time could not be saved.");
  return payload;
}

/**
 * Hours on one job: everyone's logged time, a form to log your own (most techs do it at the end of the day),
 * and for installs, hours used against the budgeted labor hours so the office can see a job going over.
 */
export function JobTime({ projectId, ticketId, canLog, title = "Time" }: { projectId?: string; ticketId?: string; canLog: boolean; title?: string }) {
  const [entries, setEntries] = useState<TimeEntry[] | null>(null);
  const [budget, setBudget] = useState<Budget | null>(null);
  const [me, setMe] = useState("");
  const [office, setOffice] = useState(false);
  const [form, setForm] = useState<ReturnType<typeof blankTime> | null>(null);
  const [editingId, setEditingId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const query = projectId ? `projectId=${encodeURIComponent(projectId)}` : `ticketId=${encodeURIComponent(ticketId || "")}`;

  const load = useCallback(async () => {
    try {
      const response = await fetch(`/api/time/job?${query}`, { cache: "no-store" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Time could not be loaded.");
      setEntries(payload.entries); setBudget(payload.budget); setMe(payload.currentUserEmail); setOffice(payload.office); setError("");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Time could not be loaded."); setEntries([]); }
  }, [query]);
  useEffect(() => { const task = window.setTimeout(() => void load(), 0); return () => window.clearTimeout(task); }, [load]);

  async function save() {
    if (!form) return;
    setBusy(true); setError("");
    try {
      const times = toTimes(form.date, form.start, form.end);
      if (editingId) await send(`/api/time/${editingId}`, "PATCH", { ...times, note: form.note, payType: form.payType });
      else await send("/api/time", "POST", { jobType: projectId ? "INSTALL" : "SERVICE", projectId, ticketId, ...times, note: form.note, payType: form.payType });
      setForm(null); setEditingId(""); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The time could not be saved."); }
    finally { setBusy(false); }
  }

  async function remove(entry: TimeEntry) {
    if (!window.confirm(`Delete ${hoursOf(entry.minutes)} hours on ${dayLabel(entry.startedAt)}?`)) return;
    setBusy(true); setError("");
    try { await send(`/api/time/${entry.id}`, "DELETE"); await load(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "The time could not be deleted."); }
    finally { setBusy(false); }
  }

  const total = (entries || []).reduce((sum, entry) => sum + entry.minutes, 0);
  return <section className="panel job-time">
    <div className="panel-head"><div><h2>{title}</h2><p>{hoursOf(total)} hours logged{entries?.length ? ` · ${entries.length} ${entries.length === 1 ? "entry" : "entries"}` : ""}</p></div>
      {canLog && !form && <button type="button" className="action-button" onClick={() => { setEditingId(""); setForm(blankTime()); }}>＋ Log time</button>}</div>

    {budget && budget.state !== "none" && <div className="time-budget" data-state={budget.state}>
      <div className="time-budget-bar"><i style={{ width: `${Math.min(100, budget.percent ?? 0)}%` }} /></div>
      <p><b>{budget.used} of {budget.budget} hrs</b> ({budget.percent}%) · {budget.state === "over" ? `${Math.abs(budget.remaining ?? 0)} hrs over` : `${budget.remaining} hrs left`}<small>Budget from {budget.source === "proposal" ? "the proposal's labor hours" : "quoted hours on the prints"}</small></p>
    </div>}
    {projectId && budget?.state === "none" && <p className="time-nobudget">No labor budget yet. Hours on the sent proposal or quoted hours on the prints become the budget.</p>}

    {form && <div className="time-form">
      <TimeFields value={form} onChange={setForm} />
      <div className="time-form-actions"><button type="button" className="action-button secondary" disabled={busy} onClick={() => { setForm(null); setEditingId(""); }}>Cancel</button><button type="button" className="action-button" disabled={busy} onClick={() => void save()}>{busy ? "Saving…" : editingId ? "Save changes" : "Add time"}</button></div>
    </div>}
    {error && <div className="error-banner" role="alert" style={{ margin: "0 20px 14px" }}>{error}</div>}

    {entries == null ? <div className="loading-line" /> : entries.length ? <div className="time-list">{entries.map((entry) => {
      const mine = entry.userEmail === me;
      const changeable = entry.status === "PENDING" && (mine || office);
      return <div key={entry.id} className="time-row" data-status={entry.status}>
        <span className="time-row-main"><b>{entry.userName}</b><small>{dayLabel(entry.startedAt)} · {timeRange(entry)}{entry.note ? ` · ${entry.note}` : ""}</small></span>
        <span className="time-row-side"><b>{hoursOf(entry.minutes).toFixed(2)} h{entry.payType !== "REGULAR" && <em className="pay-tag" data-pay={entry.payType}>{PAY_TYPE_SHORT[entry.payType]}</em>}</b><small>{entry.status === "APPROVED" ? "Approved" : "Pending"}</small></span>
        {changeable && <span className="time-row-actions">
          <button type="button" className="print-duplicate" disabled={busy} onClick={() => { setEditingId(entry.id); setForm({ date: dateInput(entry.startedAt), start: timeInput(entry.startedAt), end: timeInput(entry.endedAt ?? entry.startedAt), note: entry.note, payType: entry.payType }); }}>Edit</button>
          <button type="button" className="print-duplicate" disabled={busy} onClick={() => void remove(entry)}>Delete</button>
        </span>}
      </div>;
    })}</div> : <div className="panel-empty"><b>No time yet</b>{canLog ? "Log your hours here at the end of the day." : ""}</div>}
  </section>;
}
