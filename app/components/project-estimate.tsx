"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { addTakeoffEntry, buildEstimate, linkNameForRow, marginPercent, type EstimateLine, type MatchKind, type PriceBookItem, type PriceBookSettings } from "@/app/lib/price-book";
import type { ReportRow } from "@/app/lib/parts-report";

const money = (value: number | null) => value == null ? "—" : value.toLocaleString(undefined, { style: "currency", currency: "USD" });
const MATCH_LABELS: Record<MatchKind, string> = { linked: "Linked", model: "Model / part #", partial: "Part # in model", device: "Generic device" };
const itemLabel = (item: PriceBookItem) => [item.partNumber, [item.manufacturer, item.model].filter(Boolean).join(" "), item.description].filter(Boolean).join(" · ");

type PriceBook = { items: PriceBookItem[]; settings: PriceBookSettings; canManage?: boolean };

/** Prices the project's takeoff (grouped by part) against the workspace price book. Office roles only. */
export function ProjectEstimate({ organizationId, rows, refreshKey }: { organizationId: string; rows: ReportRow[]; refreshKey: number }) {
  const [priceBook, setPriceBook] = useState<PriceBook | null>(null);
  const [error, setError] = useState("");
  const [linking, setLinking] = useState("");
  // Rendered on /projects/{id}; the proposal lives at /projects/{id}/proposal.
  const proposalHref = `${(usePathname() || "").replace(/\/+$/, "")}/proposal`;
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const response = await fetch(`/api/workspaces/${organizationId}/price-book`, { cache: "no-store" });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || "The price book could not be loaded.");
        if (!cancelled) { setPriceBook(payload); setError(""); }
      } catch (cause) { if (!cancelled) setError(cause instanceof Error ? cause.message : "The price book could not be loaded."); }
    })();
    return () => { cancelled = true; };
  }, [organizationId, refreshKey]);
  const estimate = useMemo(() => priceBook ? buildEstimate(rows, priceBook.items, priceBook.settings) : null, [rows, priceBook]);
  const margin = estimate ? marginPercent(estimate.materialCost, estimate.materialSell) : null;
  const activeItems = useMemo(() => (priceBook?.items || []).filter(item => item.active), [priceBook]);

  function linked(item: PriceBookItem) {
    setPriceBook(current => current ? { ...current, items: current.items.map(entry => entry.id === item.id ? item : entry) } : current);
    setLinking("");
  }

  return <section className="panel report-panel project-estimate">
    <div className="panel-head"><div><h2>Takeoff estimate</h2><p>Parts from this project priced from your <Link href="/price-book">price book</Link>. Labor uses each part&apos;s install hours × the workspace labor rate. Visible to office users only.</p></div><div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>{estimate && <strong>{money(estimate.total)}</strong>}<Link className="action-button" href={proposalHref}>Create proposal →</Link></div></div>
    {error ? <div className="error-banner" style={{ margin: 16 }}>{error}</div> : !estimate ? <div className="loading-line" /> : <>
      <div className="report-summary estimate-summary">
        <div><span>Material cost</span><strong>{money(estimate.materialCost)}</strong></div>
        <div><span>Material sell</span><strong>{money(estimate.materialSell)}</strong>{margin != null && <small>{margin}% margin</small>}</div>
        <div><span>Labor</span><strong>{money(estimate.laborSell)}</strong><small>{estimate.laborHours.toLocaleString(undefined, { maximumFractionDigits: 2 })} hrs × {priceBook?.settings.laborRate == null ? "no rate set" : `${money(priceBook.settings.laborRate)}/hr`}</small></div>
        <div><span>Estimate total</span><strong>{money(estimate.total)}</strong></div>
      </div>
      {!!estimate.unpriced && <p className="wire-report-note">{estimate.unpriced} {estimate.unpriced === 1 ? "part has" : "parts have"} no price yet. {priceBook?.canManage ? <>Use <b>Link</b> to pick the matching <Link href="/price-book">price book</Link> part; it will be remembered for every project.</> : <>An owner or admin can link {estimate.unpriced === 1 ? "it" : "them"} to a <Link href="/price-book">price book</Link> part.</>}</p>}
      {estimate.lines.length ? <div className="report-table-wrap"><table className="report-table price-book-table">
        <thead><tr><th>System</th><th>Device</th><th>Manufacturer / model</th><th className="numeric">Qty</th><th>Price book part</th><th className="numeric">Unit sell</th><th className="numeric">Ext. sell</th><th className="numeric">Labor hrs</th></tr></thead>
        <tbody>{estimate.lines.map(line => <tr key={line.key} className={line.unitSell == null ? "unpriced" : ""}>
          <td><span className="report-system">{line.system}</span></td>
          <td>{line.device}</td>
          <td>{line.manufacturer}<small>{line.model}</small></td>
          <td className="numeric"><b>{line.count}</b></td>
          <td>
            {line.item ? <>{line.item.partNumber || line.item.model}<small>{line.item.description}{line.matchedBy && ` · ${MATCH_LABELS[line.matchedBy]}`}</small>{line.unitSell == null && <small>Matched, but this part has no cost or sell price.</small>}</>
              : <em>{line.ambiguous ? "Several price book parts match" : "Not in price book"}</em>}
            {priceBook?.canManage && line.unitSell == null && (linking === line.key
              ? <LinkPart organizationId={organizationId} line={line} items={activeItems} onCancel={() => setLinking("")} onLinked={linked} />
              : <div><button type="button" className="print-duplicate" onClick={() => setLinking(line.key)} disabled={!activeItems.length}>Link…</button></div>)}
          </td>
          <td className="numeric">{money(line.unitSell)}</td>
          <td className="numeric">{money(line.extSell)}</td>
          <td className="numeric">{line.extLabor ?? "—"}</td>
        </tr>)}</tbody>
      </table></div> : <div className="panel-empty"><b>No devices to price yet</b>Place devices on a project print and they will be priced here.</div>}
    </>}
  </section>;
}

/** Saves this job part's model (or device name) on the chosen price book part so it is priced here and on future projects. */
function LinkPart({ organizationId, line, items, onCancel, onLinked }: { organizationId: string; line: EstimateLine; items: PriceBookItem[]; onCancel: () => void; onLinked: (item: PriceBookItem) => void }) {
  const [query, setQuery] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const name = linkNameForRow(line);
  const listId = `link-${line.key.replace(/[^a-z0-9]+/gi, "-")}`;
  const options = useMemo(() => {
    const labels = new Map<string, PriceBookItem>();
    for (const item of items) { let label = itemLabel(item); if (labels.has(label)) label = `${label} (${item.vendor || item.id.slice(0, 6)})`; labels.set(label, item); }
    return labels;
  }, [items]);
  const chosen = options.get(query);

  async function save() {
    if (!chosen || saving) return;
    setSaving(true); setError("");
    try {
      const response = await fetch(`/api/workspaces/${organizationId}/price-book/${chosen.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ item: { takeoffDevice: addTakeoffEntry(chosen.takeoffDevice, name) } }) });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "The part could not be linked.");
      onLinked(payload.item as PriceBookItem);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The part could not be linked."); setSaving(false); }
  }

  return <div className="estimate-link" style={{ display: "grid", gap: 6, marginTop: 6, minWidth: 220 }}>
    <label htmlFor={listId}><small>Price “{name}” as:</small></label>
    <input id={listId} list={`${listId}-options`} value={query} onChange={event => setQuery(event.target.value)} placeholder="Search part #, model, description…" disabled={saving} autoFocus />
    <datalist id={`${listId}-options`}>{[...options.keys()].map(label => <option key={label} value={label} />)}</datalist>
    <div style={{ display: "flex", gap: 6 }}><button type="button" className="print-duplicate" onClick={() => void save()} disabled={!chosen || saving}>{saving ? "Linking…" : "Link part"}</button><button type="button" className="print-duplicate" onClick={onCancel} disabled={saving}>Cancel</button></div>
    {error && <small role="alert" className="price-book-error">{error}</small>}
  </div>;
}
