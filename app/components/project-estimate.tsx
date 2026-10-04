"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { buildEstimate, marginPercent, type PriceBookItem, type PriceBookSettings } from "@/app/lib/price-book";
import type { ReportRow } from "@/app/lib/parts-report";
import { PROPOSAL_STATUSES, formatProposalNumber, linesFromEstimate, type ProposalStatus } from "@/app/lib/proposal";

type ProjectProposal = { id: string; number: number; title: string; status: ProposalStatus; total: number };

const money = (value: number | null) => value == null ? "—" : value.toLocaleString(undefined, { style: "currency", currency: "USD" });

/** Prices the project's takeoff (grouped by part) against the workspace price book. Office roles only. */
export function ProjectEstimate({ organizationId, project, rows, refreshKey }: { organizationId: string; project: { id: string; name: string; companyName: string }; rows: ReportRow[]; refreshKey: number }) {
  const [priceBook, setPriceBook] = useState<{ items: PriceBookItem[]; settings: PriceBookSettings } | null>(null);
  const [proposals, setProposals] = useState<ProjectProposal[]>([]);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const response = await fetch(`/api/workspaces/${organizationId}/price-book`, { cache: "no-store" });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || "The price book could not be loaded.");
        if (!cancelled) { setPriceBook(payload); setError(""); }
        const proposalResponse = await fetch(`/api/workspaces/${organizationId}/proposals?projectId=${encodeURIComponent(project.id)}`, { cache: "no-store" });
        if (proposalResponse.ok && !cancelled) setProposals((await proposalResponse.json()).proposals);
      } catch (cause) { if (!cancelled) setError(cause instanceof Error ? cause.message : "The price book could not be loaded."); }
    })();
    return () => { cancelled = true; };
  }, [organizationId, project.id, refreshKey]);
  const estimate = useMemo(() => priceBook ? buildEstimate(rows, priceBook.items, priceBook.settings) : null, [rows, priceBook]);
  const margin = estimate ? marginPercent(estimate.materialCost, estimate.materialSell) : null;

  async function createProposal() {
    if (!estimate || creating) return;
    setCreating(true); setError("");
    try {
      // Link the customer automatically when one already matches the project's company name.
      const customerResponse = await fetch(`/api/workspaces/${organizationId}/customers`, { cache: "no-store" });
      const customerList = customerResponse.ok ? (await customerResponse.json()).customers as { id: string; name: string }[] : [];
      const companyName = project.companyName.trim().toLocaleLowerCase();
      const customer = companyName ? customerList.find(item => item.name.trim().toLocaleLowerCase() === companyName) : undefined;
      const response = await fetch(`/api/workspaces/${organizationId}/proposals`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ title: project.name, projectId: project.id, customerId: customer?.id ?? null, content: { lines: linesFromEstimate(estimate.lines), laborHours: estimate.laborHours } }) });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "The proposal could not be created.");
      window.location.assign(`/proposals/${organizationId}/${payload.proposal.id}`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The proposal could not be created."); setCreating(false); }
  }

  return <section className="panel report-panel project-estimate">
    <div className="panel-head"><div><h2>Takeoff estimate</h2><p>Parts from this project priced from your <Link href="/price-book">price book</Link>. Labor uses each part&apos;s install hours × the workspace labor rate. Visible to office users only.</p></div>{estimate && <div className="proposal-inline"><strong>{money(estimate.total)}</strong><button type="button" className="action-button" disabled={creating || !estimate.lines.length} onClick={() => void createProposal()}>{creating ? "Creating…" : "Create proposal"}</button></div>}</div>
    {!!proposals.length && <div className="estimate-proposals"><span>Proposals for this project:</span>{proposals.map(item => <Link key={item.id} href={`/proposals/${organizationId}/${item.id}`}><b>{formatProposalNumber(item.number)}</b> {PROPOSAL_STATUSES.find(status => status.id === item.status)?.label} · {money(item.total)}</Link>)}</div>}
    {error ? <div className="error-banner" style={{ margin: 16 }}>{error}</div> : !estimate ? <div className="loading-line" /> : <>
      <div className="report-summary estimate-summary">
        <div><span>Material cost</span><strong>{money(estimate.materialCost)}</strong></div>
        <div><span>Material sell</span><strong>{money(estimate.materialSell)}</strong>{margin != null && <small>{margin}% margin</small>}</div>
        <div><span>Labor</span><strong>{money(estimate.laborSell)}</strong><small>{estimate.laborHours.toLocaleString(undefined, { maximumFractionDigits: 2 })} hrs × {priceBook?.settings.laborRate == null ? "no rate set" : `${money(priceBook.settings.laborRate)}/hr`}</small></div>
        <div><span>Estimate total</span><strong>{money(estimate.total)}</strong></div>
      </div>
      {!!estimate.unpriced && <p className="wire-report-note">{estimate.unpriced} {estimate.unpriced === 1 ? "part has" : "parts have"} no price yet. Add {estimate.unpriced === 1 ? "it" : "them"} to the <Link href="/price-book">price book</Link> by model, or set a takeoff device for generic icons.</p>}
      {estimate.lines.length ? <div className="report-table-wrap"><table className="report-table price-book-table">
        <thead><tr><th>System</th><th>Device</th><th>Manufacturer / model</th><th className="numeric">Qty</th><th>Price book part</th><th className="numeric">Unit sell</th><th className="numeric">Ext. sell</th><th className="numeric">Labor hrs</th></tr></thead>
        <tbody>{estimate.lines.map(line => <tr key={line.key} className={line.unitSell == null ? "unpriced" : ""}>
          <td><span className="report-system">{line.system}</span></td>
          <td>{line.device}</td>
          <td>{line.manufacturer}<small>{line.model}</small></td>
          <td className="numeric"><b>{line.count}</b></td>
          <td>{line.item ? <>{line.item.partNumber || line.item.model}<small>{line.item.description}</small></> : <em>Not in price book</em>}</td>
          <td className="numeric">{money(line.unitSell)}</td>
          <td className="numeric">{money(line.extSell)}</td>
          <td className="numeric">{line.extLabor ?? "—"}</td>
        </tr>)}</tbody>
      </table></div> : <div className="panel-empty"><b>No devices to price yet</b>Place devices on a project print and they will be priced here.</div>}
    </>}
  </section>;
}
