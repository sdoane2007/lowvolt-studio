"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { canViewPricing, type ProjectRole } from "@/app/lib/access";
import { PROPOSAL_STATUSES, formatProposalNumber, type ProposalStatus } from "@/app/lib/proposal";

type Workspace = { id: string; name: string; role: ProjectRole };
type ProposalSummary = { id: string; number: number; title: string; status: ProposalStatus; total: number; updatedAt: number; projectId: string | null; projectName: string | null; customerName: string | null };
const money = (value: number) => value.toLocaleString(undefined, { style: "currency", currency: "USD" });

export function ProposalsClient() {
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [workspaceId, setWorkspaceId] = useState("");
  const [proposals, setProposals] = useState<ProposalSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [status, setStatus] = useState<ProposalStatus | "">("");
  const [search, setSearch] = useState("");
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    const task = window.setTimeout(async () => {
      try {
        const response = await fetch("/api/workspaces", { cache: "no-store" });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || "Company workspaces could not be loaded.");
        const next = (payload.workspaces as Workspace[]).filter(workspace => canViewPricing(workspace.role));
        setWorkspaces(next); setWorkspaceId(next[0]?.id || "");
        if (!next.length) setLoading(false);
      } catch (cause) { setError(cause instanceof Error ? cause.message : "Company workspaces could not be loaded."); setLoading(false); }
    }, 0);
    return () => window.clearTimeout(task);
  }, []);

  useEffect(() => {
    if (!workspaceId) return;
    let cancelled = false;
    const task = window.setTimeout(async () => {
      setLoading(true); setError("");
      try {
        const response = await fetch(`/api/workspaces/${workspaceId}/proposals`, { cache: "no-store" });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || "Proposals could not be loaded.");
        if (!cancelled) setProposals(payload.proposals);
      } catch (cause) { if (!cancelled) setError(cause instanceof Error ? cause.message : "Proposals could not be loaded."); }
      finally { if (!cancelled) setLoading(false); }
    }, 0);
    return () => { cancelled = true; window.clearTimeout(task); };
  }, [workspaceId]);

  const filtered = useMemo(() => {
    const terms = search.toLocaleLowerCase().split(/\s+/).filter(Boolean);
    return proposals.filter(item => (!status || item.status === status) && terms.every(term => [formatProposalNumber(item.number), item.title, item.customerName || "", item.projectName || ""].some(value => value.toLocaleLowerCase().includes(term))));
  }, [proposals, search, status]);
  const counts = useMemo(() => Object.fromEntries(PROPOSAL_STATUSES.map(({ id }) => [id, proposals.filter(item => item.status === id).length])), [proposals]);
  const openValue = proposals.filter(item => item.status === "SENT").reduce((sum, item) => sum + item.total, 0);
  const wonValue = proposals.filter(item => item.status === "ACCEPTED").reduce((sum, item) => sum + item.total, 0);

  async function create() {
    if (creating || !workspaceId) return;
    setCreating(true); setError("");
    try {
      const response = await fetch(`/api/workspaces/${workspaceId}/proposals`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ title: "New proposal" }) });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "The proposal could not be created.");
      window.location.assign(`/proposals/${workspaceId}/${payload.proposal.id}`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The proposal could not be created."); setCreating(false); }
  }

  if (!loading && !workspaces.length && !error) return <div className="app-main"><div className="panel"><div className="panel-empty"><b>Proposals are limited to office users</b>Ask a workspace owner or admin for Designer, Admin, or Owner access.</div></div></div>;

  return <div className="app-main">
    <div className="page-title-row">
      <div><p className="page-kicker">Sales</p><h1 className="page-title">Proposals</h1><p className="page-subtitle">Quote jobs with a full item breakdown, project labor, and your choice of billing terms. Start one from a project&apos;s Reports tab to bring in the takeoff automatically.</p></div>
      <div className="page-actions">{workspaces.length > 1 && <select className="proposal-workspace-select" aria-label="Company workspace" value={workspaceId} onChange={event => setWorkspaceId(event.target.value)}>{workspaces.map(workspace => <option key={workspace.id} value={workspace.id}>{workspace.name}</option>)}</select>}<button className="action-button" type="button" disabled={creating || !workspaceId} onClick={() => void create()}>{creating ? "Creating…" : "＋ Blank proposal"}</button></div>
    </div>
    {error && <div className="error-banner" role="alert">{error}</div>}
    <div className="report-summary proposal-summary panel">
      <div><span>Open (sent)</span><strong>{money(openValue)}</strong><small>{counts.SENT} proposals</small></div>
      <div><span>Won (accepted)</span><strong>{money(wonValue)}</strong><small>{counts.ACCEPTED} proposals</small></div>
      <div><span>Drafts</span><strong>{counts.DRAFT}</strong></div>
    </div>
    <div className="dashboard-toolbar price-book-toolbar">
      <label className="search-box"><input type="search" placeholder="Search number, title, customer, project…" value={search} onChange={event => setSearch(event.target.value)} aria-label="Search proposals" /></label>
      <div className="proposal-status-filter" role="group" aria-label="Filter by status">
        <button type="button" className={status === "" ? "active" : ""} onClick={() => setStatus("")}>All <span>{proposals.length}</span></button>
        {PROPOSAL_STATUSES.map(item => <button type="button" key={item.id} className={status === item.id ? "active" : ""} onClick={() => setStatus(item.id)}>{item.label} <span>{counts[item.id]}</span></button>)}
      </div>
    </div>
    <section className="panel price-book-panel">
      {loading ? <div className="loading-line" /> : !proposals.length ? <div className="panel-empty"><b>No proposals yet</b>Open a project, go to Reports, and choose “Create proposal” to price its takeoff. Or start a blank proposal.</div> : <div className="report-table-wrap"><table className="report-table price-book-table">
        <thead><tr><th>Number</th><th>Proposal</th><th>Customer</th><th>Status</th><th className="numeric">Total</th><th>Updated</th></tr></thead>
        <tbody>{filtered.map(item => <tr key={item.id}>
          <td><Link href={`/proposals/${workspaceId}/${item.id}`}><b>{formatProposalNumber(item.number)}</b></Link></td>
          <td><Link href={`/proposals/${workspaceId}/${item.id}`}>{item.title}</Link>{item.projectName && <small>{item.projectName}</small>}</td>
          <td>{item.customerName || "—"}</td>
          <td><span className={`proposal-status status-${item.status.toLowerCase()}`}>{PROPOSAL_STATUSES.find(entry => entry.id === item.status)?.label}</span></td>
          <td className="numeric">{money(item.total)}</td>
          <td>{new Date(item.updatedAt).toLocaleDateString()}</td>
        </tr>)}</tbody>
      </table>{!filtered.length && <div className="panel-empty"><b>No matching proposals</b>Try a different search or status.</div>}</div>}
    </section>
  </div>;
}
