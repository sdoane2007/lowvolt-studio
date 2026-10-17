"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { TimeFields, blankTime, dayLabel, timeRange, toTimes } from "@/app/components/job-time";
import { PAY_TYPES, PAY_TYPE_SHORT, hoursOf, timesheetCsv, timesheetTotals, weekRange, type TimeEntry } from "@/app/lib/time-tracking";

type Job = { key: string; jobType: "INSTALL" | "SERVICE"; projectId: string | null; ticketId: string | null; label: string; customerName: string; assigned: boolean };

const weekTitle = (start: number) => { const end = new Date(start); end.setDate(end.getDate() + 6); return `${new Date(start).toLocaleDateString([], { month: "short", day: "numeric" })} – ${end.toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" })}`; };
// Entries from the API also carry their workspace, which service call links need.
const jobHref = (entry: TimeEntry & { organizationId?: string }) => entry.jobType === "SERVICE" ? (entry.organizationId ? `/service/${entry.organizationId}/${entry.ticketId}` : null) : `/projects/${entry.projectId}?tab=install`;

/** Weekly timesheets. Techs add the day's hours job by job; the office reviews everyone, approves, and exports for payroll or QuickBooks. */
export function TimesheetClient() {
  const [weekStart, setWeekStart] = useState(() => weekRange(new Date()).start);
  const [entries, setEntries] = useState<TimeEntry[] | null>(null);
  const [canApprove, setCanApprove] = useState(false);
  const [mineOnly, setMineOnly] = useState(false);
  const [person, setPerson] = useState("all");
  const [jobs, setJobs] = useState<Job[] | null>(null);
  const [adding, setAdding] = useState<(ReturnType<typeof blankTime> & { job: string }) | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const weekEnd = useMemo(() => { const end = new Date(weekStart); end.setDate(end.getDate() + 7); return end.getTime(); }, [weekStart]);

  const load = useCallback(async () => {
    try {
      const response = await fetch(`/api/time?from=${weekStart}&to=${weekEnd}${mineOnly ? "&mine=1" : ""}`, { cache: "no-store" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Time could not be loaded.");
      setEntries(payload.entries); setCanApprove(payload.canApprove); setSelected(new Set()); setError("");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Time could not be loaded."); setEntries([]); }
  }, [weekStart, weekEnd, mineOnly]);
  useEffect(() => { const task = window.setTimeout(() => void load(), 0); return () => window.clearTimeout(task); }, [load]);

  async function openAdd() {
    setAdding({ ...blankTime(), job: "" }); setError(""); setMessage("");
    if (!jobs) {
      try { const payload = await (await fetch("/api/time/jobs", { cache: "no-store" })).json(); setJobs(payload.jobs || []); setAdding((current) => current && !current.job && payload.jobs?.[0]?.assigned ? { ...current, job: payload.jobs[0].key } : current); }
      catch { setJobs([]); }
    }
  }

  async function saveNew(keepOpen: boolean) {
    if (!adding) return;
    const job = jobs?.find((item) => item.key === adding.job);
    if (!job) { setError("Choose the install or service call."); return; }
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/time", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jobType: job.jobType, projectId: job.projectId, ticketId: job.ticketId, ...toTimes(adding.date, adding.start, adding.end), note: adding.note, payType: adding.payType }) });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || "The time could not be saved.");
      setMessage(`Added ${hoursOf(payload.entry.minutes)} hours on ${job.label}.`);
      // Next job of the day usually starts when this one ended.
      setAdding(keepOpen ? { date: adding.date, start: adding.end, end: adding.end, note: "", payType: adding.payType, job: "" } : null);
      await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The time could not be saved."); }
    finally { setBusy(false); }
  }

  async function approve(ids: string[], value: boolean) {
    if (!ids.length) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const response = await fetch("/api/time/approve", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ids, approve: value }) });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || "The time could not be updated.");
      setMessage(`${value ? "Approved" : "Unapproved"} ${payload.changed} ${payload.changed === 1 ? "entry" : "entries"}.`);
      await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The time could not be updated."); }
    finally { setBusy(false); }
  }

  const visible = useMemo(() => (entries || []).filter((entry) => person === "all" || entry.userEmail === person), [entries, person]);
  const totals = useMemo(() => timesheetTotals(entries || []), [entries]);
  const days = useMemo(() => {
    const groups = new Map<string, TimeEntry[]>();
    for (const entry of [...visible].sort((a, b) => b.startedAt - a.startedAt)) { const key = new Date(entry.startedAt).toDateString(); groups.set(key, [...(groups.get(key) || []), entry]); }
    return [...groups.entries()];
  }, [visible]);
  const pendingCount = visible.filter((entry) => entry.status === "PENDING").length;

  function exportCsv() {
    const blob = new Blob([timesheetCsv(visible)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url; link.download = `timesheet ${new Date(weekStart).toISOString().slice(0, 10)}${person !== "all" ? ` ${visible[0]?.userName || ""}` : ""}.csv`;
    document.body.appendChild(link); link.click(); link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return <div className="app-main">
    <div className="page-title-row">
      <div><h1 className="page-title">Time</h1></div>
      <div className="page-actions home-actions"><button type="button" className="action-button" onClick={() => void openAdd()}>＋ Add time</button></div>
    </div>

    <div className="week-nav">
      <button type="button" className="action-button secondary" aria-label="Previous week" onClick={() => { const date = new Date(weekStart); date.setDate(date.getDate() - 7); setWeekStart(weekRange(date).start); }}>‹</button>
      <b>{weekTitle(weekStart)}</b>
      <button type="button" className="action-button secondary" aria-label="Next week" disabled={weekEnd > Date.now()} onClick={() => { const date = new Date(weekStart); date.setDate(date.getDate() + 7); setWeekStart(weekRange(date).start); }}>›</button>
    </div>

    {adding && <section className="panel time-add">
      <div className="panel-head"><div><h2>Add time</h2></div></div>
      <div className="time-form">
        <label className="time-job"><span>Job</span>{jobs == null ? <div className="loading-line" /> : <select value={adding.job} onChange={(event) => setAdding({ ...adding, job: event.target.value })}>
          <option value="">Choose the install or service call…</option>
          {jobs.some((job) => job.assigned) && <optgroup label="Assigned to me">{jobs.filter((job) => job.assigned).map((job) => <option key={job.key} value={job.key}>{job.label}{job.customerName ? ` · ${job.customerName}` : ""}</option>)}</optgroup>}
          <optgroup label="All open jobs">{jobs.filter((job) => !job.assigned).map((job) => <option key={job.key} value={job.key}>{job.label}{job.customerName ? ` · ${job.customerName}` : ""}</option>)}</optgroup>
        </select>}</label>
        <TimeFields value={adding} onChange={(value) => setAdding({ ...adding, ...value })} />
        <div className="time-form-actions">
          <button type="button" className="action-button secondary" disabled={busy} onClick={() => setAdding(null)}>Done</button>
          <button type="button" className="action-button secondary" disabled={busy} onClick={() => void saveNew(true)}>Add &amp; next job</button>
          <button type="button" className="action-button" disabled={busy} onClick={() => void saveNew(false)}>{busy ? "Saving…" : "Add time"}</button>
        </div>
      </div>
    </section>}
    {error && <div className="error-banner" role="alert">{error}</div>}
    {message && <p role="status" className="ticket-message">{message}</p>}

    {canApprove && <div className="dashboard-toolbar">
      <label className="workspace-filter"><span className="sr-only">Person</span><select value={person} onChange={(event) => setPerson(event.target.value)}><option value="all">Everyone</option>{totals.map((row) => <option key={row.userEmail} value={row.userEmail}>{row.userName}</option>)}</select></label>
      <label className="price-book-check"><input type="checkbox" checked={mineOnly} onChange={(event) => { setMineOnly(event.target.checked); setPerson("all"); }} /> Only my time</label>
      <span className="toolbar-meta"><button type="button" className="action-button secondary" disabled={!visible.length} onClick={exportCsv}>↓ Spreadsheet</button></span>
    </div>}

    <section className="home-kpis time-totals">{totals.length ? totals.filter((row) => person === "all" || row.userEmail === person).map((row) => <button key={row.userEmail} type="button" onClick={() => canApprove && setPerson(person === row.userEmail ? "all" : row.userEmail)}>
      <b>{hoursOf(row.minutes).toFixed(1)} h</b><span>{row.userName}{row.minutes > 40 * 60 ? " · over 40" : ""}</span><small>{PAY_TYPES.filter((type) => row.byPayType[type] > 0).map((type) => `${PAY_TYPE_SHORT[type]} ${hoursOf(row.byPayType[type]).toFixed(1)}`).join(" · ") || "—"}</small><small>{hoursOf(row.approvedMinutes).toFixed(1)} approved · {hoursOf(row.billableMinutes).toFixed(1)} billable</small>
    </button>) : null}</section>

    {canApprove && !!visible.length && <div className="time-approve-bar">
      <span>{selected.size ? `${selected.size} selected` : `${visible.filter((entry) => entry.status === "PENDING").length} pending`}</span>
      <button type="button" className="action-button secondary" disabled={busy || !selected.size} onClick={() => void approve([...selected].filter((id) => visible.find((entry) => entry.id === id)?.status === "APPROVED"), false)}>Unapprove</button>
      <button type="button" className="action-button" disabled={busy || !pendingCount} onClick={() => void approve(selected.size ? [...selected].filter((id) => visible.find((entry) => entry.id === id)?.status === "PENDING") : visible.filter((entry) => entry.status === "PENDING").map((entry) => entry.id), true)}>{selected.size ? "Approve selected" : "Approve all shown"}</button>
    </div>}

    <section className="panel" style={{ marginTop: 14 }}>
      {entries == null ? <div className="loading-line" /> : !days.length ? <div className="panel-empty"><b>No time this week</b>Tap ＋ Add time to log today&apos;s jobs.</div>
        : days.map(([day, list]) => <div key={day} className="time-day">
            <h3><span>{dayLabel(list[0].startedAt)}</span><b>{hoursOf(list.reduce((sum, entry) => sum + entry.minutes, 0)).toFixed(2)} h</b></h3>
            {list.map((entry) => <div key={entry.id} className="time-row" data-status={entry.status}>
              {canApprove && <input type="checkbox" aria-label="Select" checked={selected.has(entry.id)} onChange={(event) => setSelected((current) => { const next = new Set(current); if (event.target.checked) next.add(entry.id); else next.delete(entry.id); return next; })} />}
              <span className="time-row-main"><b>{jobHref(entry) ? <Link href={jobHref(entry)!}>{entry.jobNumber || entry.jobLabel}</Link> : entry.jobNumber} {entry.jobLabel}</b><small>{canApprove ? `${entry.userName} · ` : ""}{entry.customerName ? `${entry.customerName} · ` : ""}{timeRange(entry)}{entry.note ? ` · ${entry.note}` : ""}</small></span>
              <span className="time-row-side"><b>{hoursOf(entry.minutes).toFixed(2)} h{entry.payType !== "REGULAR" && <em className="pay-tag" data-pay={entry.payType}>{PAY_TYPE_SHORT[entry.payType]}</em>}</b><small>{entry.status === "APPROVED" ? "Approved" : "Pending"}{entry.billable ? " · billable" : ""}</small></span>
            </div>)}
          </div>)}
    </section>
  </div>;
}
