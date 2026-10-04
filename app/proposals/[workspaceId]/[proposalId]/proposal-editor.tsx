"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import type { Customer } from "@/app/lib/customer";
import { effectiveSell, type PriceBookItem, type PriceBookSettings } from "@/app/lib/price-book";
import { BILLING_METHODS, DEFAULT_MILESTONES, PROPOSAL_STATUSES, billingError, billingSchedule, formatProposalNumber, lineTotal, proposalTotals, type Billing, type ProposalContent, type ProposalLine, type ProposalStatus } from "@/app/lib/proposal";

type ProposalPayload = {
  canDelete: boolean;
  proposal: { id: string; number: number; title: string; status: ProposalStatus; customerId: string | null; projectId: string | null; validUntil: string | null; createdAt: number; updatedAt: number; content: ProposalContent };
  workspace: { id: string; name: string; laborRate: number | null; logoUrl: string | null };
  project: { id: string; name: string; siteName: string; address: string; companyName: string; quotedHours: number | null } | null;
};
type Draft = { title: string; status: ProposalStatus; customerId: string | null; validUntil: string | null; content: ProposalContent };

const money = (value: number | null) => value == null ? "—" : value.toLocaleString(undefined, { style: "currency", currency: "USD" });
const hours = (value: number) => value.toLocaleString(undefined, { maximumFractionDigits: 2 });
const numberInput = (value: number | null) => value == null ? "" : String(value);
const toNumber = (value: string) => value === "" ? null : Math.max(0, Number(value));
const newId = () => crypto.randomUUID();

export function ProposalEditor({ workspaceId, proposalId }: { workspaceId: string; proposalId: string }) {
  const [data, setData] = useState<ProposalPayload | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [savedJson, setSavedJson] = useState("");
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [showCustomer, setShowCustomer] = useState(false);
  const [showPicker, setShowPicker] = useState(false);
  const base = `/api/workspaces/${workspaceId}`;

  const load = useCallback(async () => {
    setError("");
    try {
      const [proposalResponse, customerResponse] = await Promise.all([fetch(`${base}/proposals/${proposalId}`, { cache: "no-store" }), fetch(`${base}/customers`, { cache: "no-store" })]);
      const payload = await proposalResponse.json();
      if (!proposalResponse.ok) throw new Error(payload.error || "The proposal could not be loaded.");
      const customerPayload = await customerResponse.json();
      const next: Draft = { title: payload.proposal.title, status: payload.proposal.status, customerId: payload.proposal.customerId, validUntil: payload.proposal.validUntil, content: payload.proposal.content };
      setData(payload); setDraft(next); setSavedJson(JSON.stringify(next));
      if (customerResponse.ok) setCustomers(customerPayload.customers);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The proposal could not be loaded."); }
  }, [base, proposalId]);
  useEffect(() => { const task = window.setTimeout(() => void load(), 0); return () => window.clearTimeout(task); }, [load]);

  const dirty = draft != null && JSON.stringify(draft) !== savedJson;
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const totals = useMemo(() => draft ? proposalTotals(draft.content) : null, [draft]);
  const schedule = useMemo(() => draft && totals ? billingSchedule(draft.content.billing, totals.total) : [], [draft, totals]);
  const scheduleError = draft ? billingError(draft.content.billing) : null;

  if (error && !data) return <div className="app-main"><div className="error-banner" role="alert">{error}</div><p><Link href="/proposals">← Back to proposals</Link></p></div>;
  if (!data || !draft || !totals) return <div className="app-main"><div className="loading-line" /></div>;

  const content = draft.content;
  // Functional updates so several quick changes (e.g. adding parts one after another) all apply.
  const setContent = (changes: Partial<ProposalContent> | ((current: ProposalContent) => Partial<ProposalContent>)) => setDraft(current => current && { ...current, content: { ...current.content, ...(typeof changes === "function" ? changes(current.content) : changes) } });
  const setBilling = (changes: Partial<Billing>) => setContent({ billing: { ...content.billing, ...changes } });
  const setLine = (id: string, changes: Partial<ProposalLine>) => setContent({ lines: content.lines.map(line => line.id === id ? { ...line, ...changes } : line) });
  const moveLine = (index: number, offset: number) => { const lines = [...content.lines]; const [line] = lines.splice(index, 1); lines.splice(index + offset, 0, line); setContent({ lines }); };
  const customer = customers.find(item => item.id === draft.customerId) || null;

  async function save() {
    if (!draft || saving) return false;
    if (scheduleError) { setError(scheduleError); return false; }
    setSaving(true); setError("");
    try {
      const response = await fetch(`${base}/proposals/${proposalId}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(draft) });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "The proposal could not be saved.");
      setSavedJson(JSON.stringify(draft));
      return true;
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The proposal could not be saved."); return false; }
    finally { setSaving(false); }
  }

  async function downloadPdf() {
    if (!data || !draft || exporting) return;
    if (totals!.unpricedLines && !confirm(`${totals!.unpricedLines} line ${totals!.unpricedLines === 1 ? "has" : "lines have"} no price and will print as “Included”. Continue?`)) return;
    setExporting(true); setError("");
    try {
      const { buildProposalPdf } = await import("@/app/lib/proposal-pdf");
      const { blob, fileName } = await buildProposalPdf({ number: data.proposal.number, title: draft.title, createdAt: data.proposal.createdAt, validUntil: draft.validUntil, content: draft.content, workspace: data.workspace, customer, project: data.project });
      const url = URL.createObjectURL(blob);
      Object.assign(document.createElement("a"), { href: url, download: fileName }).click();
      window.setTimeout(() => URL.revokeObjectURL(url), 2000);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The PDF could not be created."); }
    finally { setExporting(false); }
  }

  async function remove() {
    if (!confirm(`Delete ${formatProposalNumber(data!.proposal.number)}? This cannot be undone.`)) return;
    const response = await fetch(`${base}/proposals/${proposalId}`, { method: "DELETE" });
    if (response.ok) window.location.assign("/proposals");
    else setError((await response.json().catch(() => ({}))).error || "The proposal could not be deleted.");
  }

  async function insertProjectScope() {
    if (!data?.project) return;
    try {
      const response = await fetch(`/api/projects/${data.project.id}`, { cache: "no-store" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Project scope could not be loaded.");
      const scopes = [...new Set((payload.prints as { name: string; scopeOfWork?: { content: string } | null }[]).map(print => print.scopeOfWork?.content.trim() || "").filter(Boolean))];
      if (!scopes.length) { setError("No scope of work has been written on this project's prints yet."); return; }
      setContent({ scopeOfWork: [content.scopeOfWork.trim(), ...scopes].filter(Boolean).join("\n\n") });
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Project scope could not be loaded."); }
  }

  return <div className="app-main proposal-editor">
    <p className="detail-back"><Link href="/proposals">← Proposals</Link>{data.project && <> · <Link href={`/projects/${data.project.id}?tab=reports`}>{data.project.name}</Link></>}</p>
    <div className="page-title-row">
      <div className="proposal-title-block">
        <p className="page-kicker">{formatProposalNumber(data.proposal.number)}</p>
        <input className="proposal-title-input" aria-label="Proposal title" value={draft.title} maxLength={160} onChange={event => setDraft({ ...draft, title: event.target.value })} />
      </div>
      <div className="page-actions proposal-actions">
        <select aria-label="Proposal status" className={`proposal-status-select status-${draft.status.toLowerCase()}`} value={draft.status} onChange={event => setDraft({ ...draft, status: event.target.value as ProposalStatus })}>{PROPOSAL_STATUSES.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select>
        <button type="button" className="action-button secondary" disabled={exporting} onClick={() => void downloadPdf()}>{exporting ? "Preparing…" : "↓ Proposal PDF"}</button>
        <button type="button" className="action-button" disabled={!dirty || saving} onClick={() => void save()}>{saving ? "Saving…" : dirty ? "Save changes" : "Saved"}</button>
      </div>
    </div>
    {error && <div className="error-banner" role="alert">{error}</div>}

    <div className="proposal-layout">
      <div className="proposal-main">
        <section className="panel proposal-section">
          <div className="panel-head"><div><h2>Customer &amp; dates</h2><p>Printed on the proposal.</p></div></div>
          <div className="proposal-fields">
            <label className="form-field"><span>Customer</span><span className="proposal-inline"><select value={draft.customerId || ""} onChange={event => setDraft({ ...draft, customerId: event.target.value || null })}><option value="">Select a customer…</option>{customers.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select><button type="button" className="action-button secondary" onClick={() => setShowCustomer(true)}>＋ New</button></span></label>
            <label className="form-field"><span>Valid until</span><input type="date" value={draft.validUntil || ""} onChange={event => setDraft({ ...draft, validUntil: event.target.value || null })} /></label>
            {customer && <div className="proposal-customer-card"><b>{customer.name}</b>{[customer.contactName, customer.address, [customer.phone, customer.email].filter(Boolean).join(" · ")].filter(Boolean).map(value => <span key={value}>{value}</span>)}</div>}
          </div>
        </section>

        <section className="panel proposal-section">
          <div className="panel-head"><div><h2>Equipment &amp; materials</h2><p>Every line prints on the proposal with quantity, part number, description, unit price, and amount. Cost is internal only.</p></div><div className="proposal-inline"><button type="button" className="action-button secondary" onClick={() => setShowPicker(true)}>＋ From price book</button><button type="button" className="action-button secondary" onClick={() => setContent({ lines: [...content.lines, { id: newId(), section: content.lines.at(-1)?.section || "", partNumber: "", manufacturer: "", model: "", description: "New item", quantity: 1, unit: "ea", unitCost: null, unitSell: null, laborHours: null, taxable: true }] })}>＋ Custom line</button></div></div>
          {content.lines.length ? <div className="report-table-wrap"><table className="report-table proposal-lines">
            <thead><tr><th>Section</th><th>Part #</th><th>Item</th><th className="numeric">Qty</th><th className="numeric">Unit cost</th><th className="numeric">Unit price</th><th className="numeric">Amount</th><th title="Taxable">Tax</th><th><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>{content.lines.map((line, index) => <tr key={line.id} className={line.unitSell == null ? "unpriced" : ""}>
              <td><input aria-label="Section" value={line.section} maxLength={60} onChange={event => setLine(line.id, { section: event.target.value })} /></td>
              <td><input aria-label="Part number" value={line.partNumber} maxLength={80} onChange={event => setLine(line.id, { partNumber: event.target.value })} /></td>
              <td className="proposal-item-cell"><input aria-label="Description" value={line.description} maxLength={400} onChange={event => setLine(line.id, { description: event.target.value })} /><span><input aria-label="Manufacturer" placeholder="Manufacturer" value={line.manufacturer} maxLength={80} onChange={event => setLine(line.id, { manufacturer: event.target.value })} /><input aria-label="Model" placeholder="Model" value={line.model} maxLength={120} onChange={event => setLine(line.id, { model: event.target.value })} /></span></td>
              <td className="numeric"><input className="proposal-number" aria-label="Quantity" type="number" min="0" step="any" value={line.quantity} onChange={event => setLine(line.id, { quantity: toNumber(event.target.value) ?? 0 })} /></td>
              <td className="numeric"><input className="proposal-number" aria-label="Unit cost" type="number" min="0" step="0.01" value={numberInput(line.unitCost)} onChange={event => setLine(line.id, { unitCost: toNumber(event.target.value) })} /></td>
              <td className="numeric"><input className="proposal-number" aria-label="Unit price" type="number" min="0" step="0.01" placeholder="Price" value={numberInput(line.unitSell)} onChange={event => setLine(line.id, { unitSell: toNumber(event.target.value) })} /></td>
              <td className="numeric"><b>{money(lineTotal(line))}</b></td>
              <td><input type="checkbox" aria-label="Taxable" checked={line.taxable} onChange={event => setLine(line.id, { taxable: event.target.checked })} /></td>
              <td className="proposal-row-actions"><button type="button" aria-label="Move up" disabled={index === 0} onClick={() => moveLine(index, -1)}>↑</button><button type="button" aria-label="Move down" disabled={index === content.lines.length - 1} onClick={() => moveLine(index, 1)}>↓</button><button type="button" aria-label="Remove line" className="danger" onClick={() => setContent({ lines: content.lines.filter(item => item.id !== line.id) })}>×</button></td>
            </tr>)}</tbody>
          </table></div> : <div className="panel-empty"><b>No items yet</b>Add parts from the price book or a custom line. Proposals created from a project start with its takeoff.</div>}
        </section>

        <section className="panel proposal-section">
          <div className="panel-head"><div><h2>Project labor</h2><p>Tech hours print as a single Project Labor line, not per item.</p></div><strong>{money(totals.labor)}</strong></div>
          <div className="proposal-fields">
            <label className="form-field"><span>Tech hours</span><input type="number" min="0" step="0.25" value={content.laborHours} onChange={event => setContent({ laborHours: toNumber(event.target.value) ?? 0 })} /></label>
            <label className="form-field"><span>Rate ($/hour)</span><input type="number" min="0" step="0.01" value={content.laborRate} onChange={event => setContent({ laborRate: toNumber(event.target.value) ?? 0 })} /></label>
            <label className="form-field full"><span>Description on proposal</span><input value={content.laborDescription} maxLength={300} onChange={event => setContent({ laborDescription: event.target.value })} /></label>
            <div className="proposal-hint full">
              <button type="button" className="print-duplicate" disabled={!totals.partLaborHours} onClick={() => setContent({ laborHours: totals.partLaborHours })}>Use price book install hours ({hours(totals.partLaborHours)})</button>
              {data.project?.quotedHours != null && <button type="button" className="print-duplicate" onClick={() => setContent({ laborHours: data.project!.quotedHours! })}>Use project quoted hours ({hours(data.project.quotedHours)})</button>}
              {data.workspace.laborRate != null && data.workspace.laborRate !== content.laborRate && <button type="button" className="print-duplicate" onClick={() => setContent({ laborRate: data.workspace.laborRate! })}>Use workspace rate ({money(data.workspace.laborRate)})</button>}
            </div>
          </div>
        </section>

        <section className="panel proposal-section">
          <div className="panel-head"><div><h2>Billing</h2><p>Choose how this job is invoiced. The schedule prints on the proposal.</p></div></div>
          <div className="proposal-billing">
            <div className="proposal-billing-methods" role="radiogroup" aria-label="Billing method">{BILLING_METHODS.map(method => <label key={method.id} className={content.billing.method === method.id ? "active" : ""}><input type="radio" name="billing-method" checked={content.billing.method === method.id} onChange={() => setBilling({ method: method.id, ...(method.id === "PROGRESS" && !content.billing.milestones.length ? { milestones: DEFAULT_MILESTONES } : {}) })} /><b>{method.label}</b><small>{method.description}</small></label>)}</div>
            <div className="proposal-fields">
              {content.billing.method === "DEPOSIT" && <label className="form-field"><span>Deposit (%)</span><input type="number" min="1" max="99" step="0.01" value={content.billing.depositPercent} onChange={event => setBilling({ depositPercent: toNumber(event.target.value) ?? 0 })} /></label>}
              <label className="form-field"><span>Invoice due (net days)</span><input type="number" min="0" max="365" step="1" placeholder="Due on receipt" value={numberInput(content.billing.netDays)} onChange={event => setBilling({ netDays: toNumber(event.target.value) })} /></label>
            </div>
            {content.billing.method === "PROGRESS" && <div className="proposal-milestones">
              {content.billing.milestones.map((milestone, index) => <div key={index}><input aria-label={`Milestone ${index + 1} name`} value={milestone.label} maxLength={80} onChange={event => setBilling({ milestones: content.billing.milestones.map((item, position) => position === index ? { ...item, label: event.target.value } : item) })} /><input aria-label={`Milestone ${index + 1} percent`} className="proposal-number" type="number" min="0" max="100" step="0.01" value={milestone.percent} onChange={event => setBilling({ milestones: content.billing.milestones.map((item, position) => position === index ? { ...item, percent: toNumber(event.target.value) ?? 0 } : item) })} /><span>%</span><button type="button" aria-label="Remove milestone" className="icon-button" onClick={() => setBilling({ milestones: content.billing.milestones.filter((_, position) => position !== index) })}>×</button></div>)}
              <button type="button" className="print-duplicate" onClick={() => setBilling({ milestones: [...content.billing.milestones, { label: `Milestone ${content.billing.milestones.length + 1}`, percent: 0 }] })}>＋ Add milestone</button>
            </div>}
            {scheduleError ? <p className="price-book-error" role="alert">{scheduleError}</p> : <table className="proposal-schedule"><tbody>{schedule.map((row, index) => <tr key={index}><td>{row.label}</td><td className="numeric">{row.percent}%</td><td className="numeric"><b>{money(row.amount)}</b></td></tr>)}</tbody></table>}
          </div>
        </section>

        <section className="panel proposal-section">
          <div className="panel-head"><div><h2>Scope, exclusions &amp; terms</h2><p>Plain text; line breaks are kept in the PDF.</p></div>{data.project && <button type="button" className="action-button secondary" onClick={() => void insertProjectScope()}>Insert project scope</button>}</div>
          <div className="proposal-fields">
            <label className="form-field full"><span>Scope of work</span><textarea rows={8} value={content.scopeOfWork} onChange={event => setContent({ scopeOfWork: event.target.value })} placeholder="Describe the work included in this proposal." /></label>
            <label className="form-field full"><span>Exclusions</span><textarea rows={3} value={content.exclusions} onChange={event => setContent({ exclusions: event.target.value })} /></label>
            <label className="form-field full"><span>Terms &amp; conditions</span><textarea rows={4} value={content.terms} onChange={event => setContent({ terms: event.target.value })} /></label>
          </div>
        </section>
        {data.canDelete && <p><button type="button" className="danger-link" onClick={() => void remove()}>Delete this proposal</button></p>}
      </div>

      <aside className="proposal-sidebar">
        <section className="panel">
          <div className="panel-head"><div><h2>Customer total</h2></div></div>
          <dl className="proposal-totals">
            <div><dt>Equipment &amp; materials</dt><dd>{money(totals.materials)}</dd></div>
            <div><dt>Project labor <small>{hours(content.laborHours)} hrs × {money(content.laborRate)}</small></dt><dd>{money(totals.labor)}</dd></div>
            <div><dt>Sales tax <span className="proposal-inline"><input aria-label="Sales tax percent" className="proposal-number" type="number" min="0" max="30" step="0.001" value={content.taxPercent} onChange={event => setContent({ taxPercent: toNumber(event.target.value) ?? 0 })} />%</span><label className="price-book-check"><input type="checkbox" checked={content.taxLabor} onChange={event => setContent({ taxLabor: event.target.checked })} /> Tax labor</label></dt><dd>{money(totals.tax)}</dd></div>
            <div className="grand"><dt>Total</dt><dd>{money(totals.total)}</dd></div>
          </dl>
        </section>
        <section className="panel proposal-internal">
          <div className="panel-head"><div><h2>Internal</h2><p>Never printed.</p></div></div>
          <dl className="proposal-totals">
            <div><dt>Material cost</dt><dd>{money(totals.materialCost)}</dd></div>
            <div><dt>Material markup</dt><dd>{money(totals.materials - totals.materialCost)}</dd></div>
            <div><dt>Gross profit <small>labor counted as revenue</small></dt><dd>{money(totals.grossProfit)}</dd></div>
            <div><dt>Margin</dt><dd>{totals.marginPercent == null ? "—" : `${totals.marginPercent}%`}</dd></div>
          </dl>
          {(totals.unpricedLines > 0 || totals.uncostedLines > 0) && <ul className="proposal-warnings">{totals.unpricedLines > 0 && <li>{totals.unpricedLines} {totals.unpricedLines === 1 ? "line has" : "lines have"} no price</li>}{totals.uncostedLines > 0 && <li>{totals.uncostedLines} {totals.uncostedLines === 1 ? "line has" : "lines have"} no cost, so margin is overstated</li>}</ul>}
        </section>
      </aside>
    </div>

    {showCustomer && <CustomerModal base={base} initialName={data.project?.companyName || ""} onClose={() => setShowCustomer(false)} onCreated={created => { setCustomers(current => [...current, created].sort((a, b) => a.name.localeCompare(b.name))); setDraft(current => current && { ...current, customerId: created.id }); setShowCustomer(false); }} />}
    {showPicker && <PriceBookPicker base={base} onClose={() => setShowPicker(false)} onPick={(item, settings) => setContent(current => ({ lines: [...current.lines, { id: newId(), section: item.category || current.lines.at(-1)?.section || "", partNumber: item.partNumber, manufacturer: item.manufacturer, model: item.model, description: item.description || [item.manufacturer, item.model].filter(Boolean).join(" "), quantity: 1, unit: item.unit || "ea", unitCost: item.unitCost, unitSell: effectiveSell(item, settings), laborHours: item.laborHours, taxable: true }] }))} />}
  </div>;
}

function CustomerModal({ base, initialName, onClose, onCreated }: { base: string; initialName: string; onClose: () => void; onCreated: (customer: Customer) => void }) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setError("");
    try {
      const response = await fetch(`${base}/customers`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ customer: Object.fromEntries(new FormData(event.currentTarget)) }) });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "The customer could not be saved.");
      onCreated(payload.customer);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The customer could not be saved."); setSaving(false); }
  }
  return <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <form className="modal price-book-modal" onSubmit={submit}>
      <div className="modal-head"><div><p className="page-kicker">Customers</p><h2>New customer</h2></div><button className="icon-button" type="button" onClick={onClose} aria-label="Close">×</button></div>
      <div className="form-grid">
        <div className="form-field full"><label htmlFor="customer-name">Customer / company name *</label><input id="customer-name" name="name" required maxLength={120} defaultValue={initialName} autoFocus /></div>
        <div className="form-field"><label htmlFor="customer-contact">Contact name</label><input id="customer-contact" name="contactName" maxLength={120} /></div>
        <div className="form-field"><label htmlFor="customer-phone">Phone</label><input id="customer-phone" name="phone" type="tel" maxLength={40} /></div>
        <div className="form-field full"><label htmlFor="customer-email">Email</label><input id="customer-email" name="email" type="email" maxLength={254} /></div>
        <div className="form-field full"><label htmlFor="customer-address">Billing address</label><textarea id="customer-address" name="address" rows={2} maxLength={400} /></div>
      </div>
      {error && <div className="error-banner" style={{ margin: "0 24px" }}>{error}</div>}
      <div className="modal-actions"><button className="action-button secondary" type="button" onClick={onClose}>Cancel</button><button className="action-button" disabled={saving}>{saving ? "Saving…" : "Add customer"}</button></div>
    </form>
  </div>;
}

function PriceBookPicker({ base, onClose, onPick }: { base: string; onClose: () => void; onPick: (item: PriceBookItem, settings: PriceBookSettings) => void }) {
  const [book, setBook] = useState<{ items: PriceBookItem[]; settings: PriceBookSettings } | null>(null);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [added, setAdded] = useState<string[]>([]);
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const response = await fetch(`${base}/price-book`, { cache: "no-store" });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || "The price book could not be loaded.");
        if (!cancelled) setBook(payload);
      } catch (cause) { if (!cancelled) setError(cause instanceof Error ? cause.message : "The price book could not be loaded."); }
    })();
    return () => { cancelled = true; };
  }, [base]);
  const results = useMemo(() => {
    const terms = search.toLocaleLowerCase().split(/\s+/).filter(Boolean);
    return (book?.items || []).filter(item => item.active && terms.every(term => [item.partNumber, item.manufacturer, item.model, item.description, item.category].some(value => value.toLocaleLowerCase().includes(term)))).slice(0, 60);
  }, [book, search]);
  return <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="modal price-book-modal" role="dialog" aria-modal="true" aria-labelledby="picker-title">
      <div className="modal-head"><div><p className="page-kicker">Price book</p><h2 id="picker-title">Add parts</h2></div><button className="icon-button" type="button" onClick={onClose} aria-label="Close">×</button></div>
      <div className="price-book-import">
        <label className="search-box"><input type="search" autoFocus placeholder="Search part #, manufacturer, model, description…" value={search} onChange={event => setSearch(event.target.value)} aria-label="Search price book" /></label>
        {error && <div className="error-banner">{error}</div>}
        {!book && !error ? <div className="loading-line" /> : <div className="proposal-picker-list">{results.map(item => <button type="button" key={item.id} onClick={() => { onPick(item, book!.settings); setAdded(current => [...current, item.id]); }}><span><b>{item.partNumber || item.model || item.description}</b><small>{[item.manufacturer, item.model, item.description].filter(Boolean).join(" · ")}</small></span><em>{money(effectiveSell(item, book!.settings))}{added.includes(item.id) && " ✓"}</em></button>)}{!results.length && <p>No matching active parts.</p>}</div>}
      </div>
      <div className="modal-actions"><span className="proposal-picker-count">{added.length ? `${added.length} added` : "Click a part to add it. You can add several."}</span><button className="action-button" type="button" onClick={onClose}>Done</button></div>
    </div>
  </div>;
}
