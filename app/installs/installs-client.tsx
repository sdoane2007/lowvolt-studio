"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { INSTALL_STATUSES, INSTALL_STATUS_LABELS, type InstallStatus, type InstallSummary } from "@/app/lib/install-jobs";

type Row = { id: string; name: string; customerName: string; siteName: string; address: string; updatedAt: number; install?: (InstallSummary & { hoursUsed?: number; budgetHours?: number | null }) | null };
type Filter = "OPEN" | InstallStatus;

const dateLabel = (value: string) => new Date(`${value}T12:00:00`).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });
const today = () => { const now = new Date(); return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`; };

/** Every install job: what is scheduled, who is on it, and what is still open. */
export function InstallsClient({ userEmail }: { userEmail: string }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<Filter>("OPEN");
  const [mine, setMine] = useState(false);

  useEffect(() => {
    const task = window.setTimeout(async () => {
      try {
        const response = await fetch("/api/projects", { cache: "no-store" });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || "Installs could not be loaded.");
        setRows((payload.projects as Row[]).filter((row) => row.install));
      } catch (cause) { setError(cause instanceof Error ? cause.message : "Installs could not be loaded."); setRows([]); }
    }, 0);
    return () => window.clearTimeout(task);
  }, []);

  const me = userEmail.toLowerCase();
  const scoped = useMemo(() => (rows || []).filter((row) => !mine || row.install!.techEmails.includes(me)), [rows, mine, me]);
  const counts = useMemo(() => {
    const result = Object.fromEntries([["OPEN", 0], ...INSTALL_STATUSES.map((status) => [status, 0])]) as Record<Filter, number>;
    for (const row of scoped) { result[row.install!.status] += 1; if (row.install!.status !== "COMPLETE") result.OPEN += 1; }
    return result;
  }, [scoped]);
  const visible = useMemo(() => scoped
    .filter((row) => filter === "OPEN" ? row.install!.status !== "COMPLETE" : row.install!.status === filter)
    // Dated jobs first, soonest first; then undated; completed ones newest first.
    .sort((a, b) => filter === "COMPLETE" ? (b.install!.completedAt ?? 0) - (a.install!.completedAt ?? 0)
      : (a.install!.scheduledDate || "9999").localeCompare(b.install!.scheduledDate || "9999") || b.updatedAt - a.updatedAt), [scoped, filter]);
  const now = today();

  return <div className="app-main">
    <div className="page-title-row">
      <div><h1 className="page-title">Installs</h1></div>
    </div>
    {error && <div className="error-banner" role="alert">{error}</div>}
    <div className="status-chips" role="group" aria-label="Filter installs">
      <button type="button" aria-pressed={filter === "OPEN"} onClick={() => setFilter("OPEN")}>Open <span>{counts.OPEN}</span></button>
      {INSTALL_STATUSES.map((status) => <button key={status} type="button" aria-pressed={filter === status} onClick={() => setFilter(status)}>{INSTALL_STATUS_LABELS[status]} <span>{counts[status]}</span></button>)}
    </div>
    <label className="price-book-check" style={{ marginTop: 12 }}><input type="checkbox" checked={mine} onChange={(event) => setMine(event.target.checked)} /> Only jobs I&apos;m assigned to</label>
    <section className="panel" style={{ marginTop: 12 }}>
      {rows == null ? <div className="loading-line" /> : !visible.length
        ? <div className="panel-empty"><b>{rows.length ? "No installs here" : "No install jobs yet"}</b>{rows.length ? "Try another filter." : "Approve a proposal, or start an install job from a project's Install tab."}</div>
        : <div className="home-list proposal-list">{visible.map((row) => { const install = row.install!; const late = install.scheduledDate && install.scheduledDate < now && install.status !== "COMPLETE"; return <Link key={row.id} href={`/projects/${row.id}?tab=install`}>
            <span className="home-list-main">
              <span className="proposal-list-top"><span className="install-chip" data-status={install.status}>{INSTALL_STATUS_LABELS[install.status]}</span><em>{install.number}</em></span>
              <b>{row.name}</b>
              <small>{[row.customerName || "No customer", row.siteName || row.address].filter(Boolean).join(" · ")}</small>
            </span>
            <span className="home-list-side">
              <b className={late ? "install-late" : ""}>{install.scheduledDate ? (install.scheduledDate === now ? "Today" : dateLabel(install.scheduledDate)) : "No date"}</b>
              <small className={install.budgetHours && (install.hoursUsed ?? 0) > install.budgetHours ? "install-late" : ""}>{install.budgetHours ? `${install.hoursUsed ?? 0} / ${install.budgetHours} hrs` : install.hoursUsed ? `${install.hoursUsed} hrs` : install.techEmails.length ? `${install.techEmails.length} on crew` : "No crew yet"}</small>
            </span>
          </Link>; })}</div>}
    </section>
  </div>;
}
