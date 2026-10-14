"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { canViewPricing, type ProjectRole } from "@/app/lib/access";
import { PROPOSAL_STATUSES, PROPOSAL_STATUS_LABELS, daysSince, type ProposalStatus, type ProposalSummary } from "@/app/lib/proposal-lifecycle";

type Row = { id: string; organizationId: string | null; organizationName: string | null; customerName: string; name: string; siteName: string; status: "ACTIVE" | "STORED"; role: ProjectRole; updatedAt: number; proposal?: ProposalSummary | null };
type Filter = "ALL" | ProposalStatus | "NONE";

const money = (value: number) => value.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const shortDate = (value: number) => new Date(value).toLocaleDateString([], { month: "short", day: "numeric" });
const FILTERS: Filter[] = ["ALL", ...PROPOSAL_STATUSES, "NONE"];
const filterLabel = (filter: Filter) => filter === "ALL" ? "All" : filter === "NONE" ? "Not started" : PROPOSAL_STATUS_LABELS[filter];

/** Every job's proposal in one list: number, status, customer, and total. Rows open the proposal page. */
export function ProposalsClient() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<Filter>("ALL");
  const [query, setQuery] = useState("");

  useEffect(() => {
    const task = window.setTimeout(async () => {
      const requested = new URLSearchParams(window.location.search).get("status") as Filter | null;
      if (requested && FILTERS.includes(requested)) setFilter(requested);
      try {
        const response = await fetch("/api/projects", { cache: "no-store" });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || "Proposals could not be loaded.");
        setRows((payload.projects as Row[]).filter((row) => row.organizationId && canViewPricing(row.role)));
      } catch (cause) { setError(cause instanceof Error ? cause.message : "Proposals could not be loaded."); setRows([]); }
    }, 0);
    return () => window.clearTimeout(task);
  }, []);

  const counts = useMemo(() => {
    const result = Object.fromEntries(FILTERS.map((item) => [item, 0])) as Record<Filter, number>;
    for (const row of rows || []) { result.ALL += 1; result[row.proposal?.status ?? "NONE"] += 1; }
    return result;
  }, [rows]);

  const visible = useMemo(() => {
    const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
    return (rows || [])
      .filter((row) => filter === "ALL" || (row.proposal?.status ?? "NONE") === filter)
      .filter((row) => { const text = [row.name, row.customerName, row.siteName, row.proposal?.number].join(" ").toLowerCase(); return terms.every((term) => text.includes(term)); })
      // Newest activity first: proposal saves count, otherwise the project's own update time.
      .sort((a, b) => Math.max(b.proposal?.updatedAt ?? 0, b.updatedAt) - Math.max(a.proposal?.updatedAt ?? 0, a.updatedAt));
  }, [rows, filter, query]);

  const sentTotal = visible.reduce((sum, row) => sum + (row.proposal?.status === "SENT" ? row.proposal.total ?? 0 : 0), 0);

  return <div className="app-main">
    <div className="page-title-row">
      <div><p className="page-kicker">Bids</p><h1 className="page-title">Proposals</h1><p className="page-subtitle">Numbered automatically. Revisions keep the number with R1, R2.</p></div>
      <div className="page-actions home-actions"><Link className="action-button" href="/dashboard?new=1"><b>＋</b> New proposal</Link></div>
    </div>
    {error && <div className="error-banner" role="alert">{error}</div>}

    <div className="status-chips" role="group" aria-label="Filter by status">
      {FILTERS.map((item) => <button key={item} type="button" aria-pressed={filter === item} onClick={() => setFilter(item)}>{filterLabel(item)} <span>{counts[item]}</span></button>)}
    </div>
    <div className="dashboard-toolbar">
      <label className="search-box"><span className="sr-only">Search proposals</span><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search by number, job, customer, or site…" /></label>
      <span className="toolbar-meta">{visible.length} {visible.length === 1 ? "job" : "jobs"}{sentTotal ? ` · ${money(sentTotal)} out` : ""}</span>
    </div>

    <section className="panel" style={{ marginTop: 14 }}>
      {rows == null ? <div className="loading-line" /> : !visible.length
        ? <div className="panel-empty"><b>{rows.length ? "No matching proposals" : "No jobs yet"}</b>{rows.length ? "Try another status or search." : "Create a project, place devices on its prints, then build the proposal."}</div>
        : <div className="home-list proposal-list">{visible.map((row) => <Link key={row.id} href={`/projects/${row.id}/proposal`}>
            <span className="home-list-main">
              <span className="proposal-list-top"><span className="proposal-chip" data-status={row.proposal?.status ?? "NONE"}>{row.proposal ? PROPOSAL_STATUS_LABELS[row.proposal.status] : "Not started"}</span>{row.proposal?.number && <em>{row.proposal.number}</em>}</span>
              <b>{row.name}</b>
              <small>{[row.customerName || "No customer", row.siteName].filter(Boolean).join(" · ")}</small>
            </span>
            <span className="home-list-side">
              <b>{row.proposal?.total != null ? money(row.proposal.total) : "—"}</b>
              <small>{row.proposal?.decidedAt ? `${PROPOSAL_STATUS_LABELS[row.proposal.status].toLowerCase()} ${shortDate(row.proposal.decidedAt)}` : row.proposal?.sentAt ? `sent ${daysSince(row.proposal.sentAt) === 0 ? "today" : `${daysSince(row.proposal.sentAt)}d ago`}` : row.proposal ? "draft" : "open to start"}</small>
            </span>
          </Link>)}</div>}
    </section>
  </div>;
}
