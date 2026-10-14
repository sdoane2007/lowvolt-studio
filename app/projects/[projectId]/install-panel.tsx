"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { deviceTypes, systems } from "@/app/lib/device-catalog";
import { DEVICE_INSTALL_STATUSES, deviceInstallStatusDetails, type DeviceInstallStatus } from "@/app/lib/device-status";
import { INSTALL_STATUSES, INSTALL_STATUS_LABELS, buildDeviceSchedule, scheduleCsv, scheduleProgress, type InstallJob, type InstallStatus } from "@/app/lib/install-jobs";
import type { ReportRow } from "@/app/lib/parts-report";

type Print = { id: string; name: string; mimeType: string; layoutJson?: string | null };
type Member = { email: string; displayName: string; role: string };
type Filter = "ALL" | DeviceInstallStatus;

const SHORT: Record<DeviceInstallStatus, string> = { NOT_STARTED: "Not started", PRE_WIRED: "Pre-wired", INSTALLED: "Installed", TESTED: "Tested" };

async function send(url: string, method: "POST" | "PATCH", body: unknown) {
  const response = await fetch(url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(payload.error || "The change could not be saved."), { status: response.status });
  return payload;
}

/** The project's Install tab: schedule and crew, progress, the device schedule, and the pick list. */
export function InstallPanel({ projectId, projectName, installJob, canManage, canUpdate, members, prints, partRows, onJobChanged }: {
  projectId: string; projectName: string; installJob: InstallJob | null; canManage: boolean; canUpdate: boolean; members: Member[]; prints: Print[]; partRows: ReportRow[];
  onJobChanged: (job: InstallJob) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [draft, setDraft] = useState(() => installJob ? { status: installJob.status, scheduledDate: installJob.scheduledDate || "", techEmails: installJob.techEmails, notes: installJob.notes } : null);
  const [statusOverrides, setStatusOverrides] = useState<Record<string, DeviceInstallStatus>>({});
  const [savingDevice, setSavingDevice] = useState("");
  const [filter, setFilter] = useState<Filter>("ALL");
  const [query, setQuery] = useState("");
  const [section, setSection] = useState<"devices" | "picklist">("devices");

  const schedule = useMemo(() => buildDeviceSchedule(prints, deviceTypes, systems).map(row => statusOverrides[row.key] ? { ...row, status: statusOverrides[row.key] } : row), [prints, statusOverrides]);
  const progress = scheduleProgress(schedule);
  const visible = useMemo(() => {
    const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
    return schedule.filter(row => (filter === "ALL" || row.status === filter) && terms.every(term => [row.label, row.device, row.model, row.manufacturer, row.location, row.door, row.printName].join(" ").toLowerCase().includes(term)));
  }, [schedule, filter, query]);

  if (!installJob || !draft) return <section className="panel install-empty">
    <div className="panel-empty"><b>No install job yet</b>{canManage ? "It is created automatically when the customer approves the proposal. For a job that was not bid here, start it now." : "The office starts the install job when the customer approves."}</div>
    {canManage && <div style={{ display: "flex", justifyContent: "center", paddingBottom: 22 }}><button type="button" className="action-button" disabled={busy} onClick={async () => {
      setBusy(true); setError("");
      try { const payload = await send(`/api/projects/${projectId}/install`, "POST", {}); onJobChanged(payload.installJob); setDraft({ status: payload.installJob.status, scheduledDate: "", techEmails: [], notes: "" }); }
      catch (cause) { setError(cause instanceof Error ? cause.message : "The install job could not be started."); }
      finally { setBusy(false); }
    }}>{busy ? "Starting…" : "Start install job"}</button></div>}
    {error && <div className="error-banner" role="alert" style={{ margin: 16 }}>{error}</div>}
  </section>;

  const job = installJob;
  const dirty = draft.status !== job.status || draft.scheduledDate !== (job.scheduledDate || "") || draft.notes !== job.notes || draft.techEmails.join() !== job.techEmails.join();
  const memberName = (email: string) => members.find(member => member.email.toLowerCase() === email.toLowerCase())?.displayName || email;

  async function patch(body: Record<string, unknown>, done?: string) {
    setBusy(true); setError(""); setMessage("");
    try {
      const payload = await send(`/api/projects/${projectId}/install`, "PATCH", body);
      onJobChanged(payload.installJob);
      setDraft({ status: payload.installJob.status, scheduledDate: payload.installJob.scheduledDate || "", techEmails: payload.installJob.techEmails, notes: payload.installJob.notes });
      if (done) setMessage(done);
      return true;
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The install job could not be saved."); return false; }
    finally { setBusy(false); }
  }

  function saveDetails() {
    if (!draft) return;
    const body: Record<string, unknown> = { status: draft.status, notes: draft.notes };
    if (canManage) { body.scheduledDate = draft.scheduledDate || null; body.techEmails = draft.techEmails; }
    void patch(body, "Install job saved.");
  }

  async function togglePicked(key: string, pulled: boolean) {
    // Changes, not the whole list, so two people ticking at once do not undo each other. Retry once if someone saved in between.
    const body = { picked: { [key]: pulled } };
    try { const payload = await send(`/api/projects/${projectId}/install`, "PATCH", body); onJobChanged(payload.installJob); setError(""); }
    catch (cause) {
      if ((cause as { status?: number }).status === 409) {
        try {
          const latest = await (await fetch(`/api/projects/${projectId}/install`, { cache: "no-store" })).json();
          if (latest.installJob) onJobChanged(latest.installJob);
          const payload = await send(`/api/projects/${projectId}/install`, "PATCH", body); onJobChanged(payload.installJob); return;
        } catch { /* fall through to the message */ }
      }
      setError(cause instanceof Error ? cause.message : "The pick list could not be saved.");
    }
  }

  async function setDeviceStatus(row: (typeof schedule)[number], status: DeviceInstallStatus) {
    if (row.status === status || savingDevice) return;
    setSavingDevice(row.key); setError("");
    try {
      await send(`/api/projects/${projectId}/prints/${row.printId}`, "PATCH", { statusUpdate: { placementId: row.placementId, status } });
      setStatusOverrides(current => ({ ...current, [row.key]: status }));
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The device status could not be saved."); }
    finally { setSavingDevice(""); }
  }

  function downloadCsv() {
    const blob = new Blob([scheduleCsv(schedule, status => deviceInstallStatusDetails[status].label)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url; link.download = `${job.number} ${projectName} device schedule.csv`.replace(/[\\/:*?"<>|]+/g, "-");
    document.body.appendChild(link); link.click(); link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const pickedCount = partRows.filter(row => job.picked[row.key]).length;

  return <div className="install-panel">
    <section className="panel install-card">
      <div className="install-head">
        <div><span className="job-number">{job.number}</span><span className="install-chip" data-status={job.status}>{INSTALL_STATUS_LABELS[job.status]}</span></div>
        <small>{job.scheduledDate ? `Scheduled ${new Date(`${job.scheduledDate}T12:00:00`).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" })}` : "No date yet"}{job.techEmails.length ? ` · ${job.techEmails.map(memberName).join(", ")}` : ""}</small>
      </div>
      <div className="install-progress" aria-label={`${progress.percent}% of devices installed or tested`}>
        <div className="install-bar">{DEVICE_INSTALL_STATUSES.map(status => progress.counts[status] ? <i key={status} style={{ flexGrow: progress.counts[status], background: deviceInstallStatusDetails[status].color }} /> : null)}</div>
        <div className="install-counts">{DEVICE_INSTALL_STATUSES.map(status => <span key={status}><i style={{ background: deviceInstallStatusDetails[status].color }} />{progress.counts[status]} {SHORT[status].toLowerCase()}</span>)}<b>{progress.percent}% done</b></div>
      </div>
      {canUpdate && <fieldset className="install-fields" disabled={busy}>
        <label className="form-field"><span>Status</span><select value={draft.status} onChange={event => setDraft({ ...draft, status: event.target.value as InstallStatus })}>{INSTALL_STATUSES.map(status => <option key={status} value={status}>{INSTALL_STATUS_LABELS[status]}</option>)}</select></label>
        {canManage && <label className="form-field"><span>Install date</span><input type="date" value={draft.scheduledDate} onChange={event => setDraft({ ...draft, scheduledDate: event.target.value })} /></label>}
        {canManage && <div className="form-field full"><span>Crew</span><div className="install-crew">{members.map(member => <label key={member.email} className="install-tech"><input type="checkbox" checked={draft.techEmails.some(email => email.toLowerCase() === member.email.toLowerCase())} onChange={event => setDraft({ ...draft, techEmails: event.target.checked ? [...draft.techEmails, member.email.toLowerCase()] : draft.techEmails.filter(email => email.toLowerCase() !== member.email.toLowerCase()) })} />{member.displayName}<small>{member.role.toLowerCase()}</small></label>)}</div></div>}
        <label className="form-field full"><span>Job notes</span><textarea rows={3} maxLength={5000} value={draft.notes} placeholder="Access, lift, materials on site, what is left…" onChange={event => setDraft({ ...draft, notes: event.target.value })} /></label>
        <div className="install-save"><button type="button" className="action-button" disabled={!dirty || busy} onClick={saveDetails}>{busy ? "Saving…" : "Save"}</button>{message && <span role="status">{message}</span>}</div>
      </fieldset>}
      {!canUpdate && job.notes && <p className="install-notes">{job.notes}</p>}
      {error && <div className="error-banner" role="alert">{error}</div>}
    </section>

    <nav className="install-switch" role="tablist" aria-label="Install lists">
      <button type="button" role="tab" aria-selected={section === "devices"} onClick={() => setSection("devices")}>Device schedule <span>{progress.total}</span></button>
      <button type="button" role="tab" aria-selected={section === "picklist"} onClick={() => setSection("picklist")}>Pick list <span>{pickedCount}/{partRows.length}</span></button>
    </nav>

    {section === "devices" ? <section className="panel">
      <div className="panel-head"><div><h2>Device schedule</h2><p>Every device on the prints with its ID, location and status. Tap a status to update it; the blueprint updates too.</p></div><button type="button" className="action-button secondary" onClick={downloadCsv} disabled={!schedule.length}>↓ Spreadsheet</button></div>
      <div className="install-filters">
        <div className="status-chips" role="group" aria-label="Filter by device status">
          <button type="button" aria-pressed={filter === "ALL"} onClick={() => setFilter("ALL")}>All <span>{progress.total}</span></button>
          {DEVICE_INSTALL_STATUSES.map(status => <button key={status} type="button" aria-pressed={filter === status} onClick={() => setFilter(status)}>{SHORT[status]} <span>{progress.counts[status]}</span></button>)}
        </div>
        <input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search ID, device, model, location…" aria-label="Search devices" />
      </div>
      {!schedule.length ? <div className="panel-empty"><b>No devices yet</b>Place devices on the project prints and they appear here.</div>
        : !visible.length ? <div className="panel-empty"><b>No matching devices</b>Try another status or search.</div>
        : <div className="device-schedule">{visible.map((row, index) => <article key={row.key} className="schedule-row">
            {(index === 0 || visible[index - 1].printId !== row.printId || visible[index - 1].page !== row.page) && <h3 className="schedule-sheet"><Link href={`/projects/${projectId}/prints/${row.printId}`}>{row.printName}{prints.find(print => print.id === row.printId)?.mimeType === "application/pdf" ? ` · Page ${row.page}` : ""}</Link></h3>}
            <div className="schedule-main">
              <b>{row.label}</b><span>{row.device}{row.quantity > 1 ? ` × ${row.quantity}` : ""}</span>
              <small>{[[row.manufacturer, row.model].filter(Boolean).join(" "), row.location, row.door].filter(Boolean).join(" · ") || row.system}</small>
            </div>
            <div className="schedule-status" role="group" aria-label={`Status of ${row.label}`}>
              {DEVICE_INSTALL_STATUSES.map(status => <button key={status} type="button" aria-pressed={row.status === status} disabled={!canUpdate || savingDevice === row.key} style={{ ["--status" as string]: deviceInstallStatusDetails[status].color }} onClick={() => void setDeviceStatus(row, status)}>{SHORT[status]}</button>)}
            </div>
          </article>)}</div>}
    </section> : <section className="panel">
      <div className="panel-head"><div><h2>Pick list</h2><p>Parts and quantities from the prints. Check items off as they are pulled for the job.</p></div></div>
      {!partRows.length ? <div className="panel-empty"><b>No parts yet</b>Place devices on the project prints to build the pick list.</div>
        : <div className="pick-list">{partRows.map(row => <label key={row.key} className="pick-row" data-pulled={!!job.picked[row.key]}>
            <input type="checkbox" checked={!!job.picked[row.key]} disabled={!canUpdate} onChange={event => void togglePicked(row.key, event.target.checked)} />
            <span><b>{row.device}</b><small>{[row.manufacturer, row.model].filter(value => value && value !== "Not specified").join(" ") || row.system}</small></span>
            <em>{row.count}</em>
          </label>)}</div>}
    </section>}
  </div>;
}
