"use client";

import { ChangeEvent, FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { canViewPricing, type ProjectRole } from "@/app/lib/access";
import { deviceTypes } from "@/app/lib/device-catalog";
import { EXPORT_HEADERS, IMPORT_FIELDS, PRICE_BOOK_CATEGORIES, effectiveSell, exportPriceBookCsv, marginPercent, prepareImport, toCsv, type ImportPreview, type PriceBookItem, type PriceBookSettings } from "@/app/lib/price-book";

type Workspace = { id: string; name: string; role: ProjectRole };
type PriceBookData = { canManage: boolean; settings: PriceBookSettings; items: PriceBookItem[] };
const PAGE_SIZE = 200;
const money = (value: number | null) => value == null ? "—" : value.toLocaleString(undefined, { style: "currency", currency: "USD" });
const takeoffDevices = [...new Set(deviceTypes.flatMap(type => type.subtypes.filter(subtype => !subtype.manufacturer).map(subtype => subtype.name)))].sort();

export function PriceBookClient() {
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [workspaceId, setWorkspaceId] = useState("");
  const [data, setData] = useState<PriceBookData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [showInactive, setShowInactive] = useState(false);
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [editing, setEditing] = useState<PriceBookItem | "new" | null>(null);
  const [importing, setImporting] = useState(false);
  const [notice, setNotice] = useState("");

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

  const load = useCallback(async (id: string) => {
    if (!id) return;
    setLoading(true); setError("");
    try {
      const response = await fetch(`/api/workspaces/${id}/price-book`, { cache: "no-store" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "The price book could not be loaded.");
      setData(payload as PriceBookData);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The price book could not be loaded."); setData(null); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { const task = window.setTimeout(() => void load(workspaceId), 0); return () => window.clearTimeout(task); }, [workspaceId, load]);

  const items = useMemo(() => data?.items ?? [], [data]);
  const categories = useMemo(() => [...new Set([...PRICE_BOOK_CATEGORIES, ...items.map(item => item.category).filter(Boolean)])].sort(), [items]);
  const filtered = useMemo(() => {
    const terms = search.toLocaleLowerCase().split(/\s+/).filter(Boolean);
    return items.filter(item => (showInactive || item.active) && (!category || item.category === category) && terms.every(term => [item.partNumber, item.manufacturer, item.model, item.description, item.vendor, item.takeoffDevice].some(value => value.toLocaleLowerCase().includes(term))));
  }, [items, search, category, showInactive]);
  const settings = data?.settings ?? { laborRate: null, defaultMarkupPercent: null };
  const activeWorkspace = workspaces.find(workspace => workspace.id === workspaceId);

  function download(name: string, csv: string) {
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = Object.assign(document.createElement("a"), { href: url, download: name });
    link.click(); window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function saved(item: PriceBookItem | null, removedId?: string) {
    setData(current => {
      if (!current) return current;
      const rest = current.items.filter(entry => entry.id !== (item?.id ?? removedId));
      return { ...current, items: item ? [item, ...rest] : rest };
    });
    setEditing(null);
  }

  if (!loading && !workspaces.length && !error) return <div className="app-main"><div className="panel"><div className="panel-empty"><b>Pricing is limited to office users</b>Ask a workspace owner or admin for Designer, Admin, or Owner access to see the price book.</div></div></div>;

  return <div className="app-main">
    <div className="page-title-row">
      <div><p className="page-kicker">Parts &amp; pricing</p><h1 className="page-title">Price book</h1><p className="page-subtitle">Your parts list with cost, sell price, and install labor. Project takeoffs are priced from these items automatically.</p></div>
      {data?.canManage && <div className="page-actions"><button className="action-button secondary" type="button" onClick={() => setImporting(true)}>↑ Import CSV</button><button className="action-button" type="button" onClick={() => setEditing("new")}>＋ Add part</button></div>}
    </div>
    {error && <div className="error-banner" role="alert">{error}</div>}
    {notice && <div className="price-book-notice" role="status">{notice}<button type="button" className="icon-button" aria-label="Dismiss" onClick={() => setNotice("")}>×</button></div>}

    <div className="price-book-settings panel">
      {workspaces.length > 1 && <label className="form-field"><span>Company workspace</span><select value={workspaceId} onChange={event => setWorkspaceId(event.target.value)}>{workspaces.map(workspace => <option key={workspace.id} value={workspace.id}>{workspace.name}</option>)}</select></label>}
      {data && <SettingsForm key={`${workspaceId}:${settings.laborRate}:${settings.defaultMarkupPercent}`} workspaceId={workspaceId} settings={settings} editable={data.canManage} onSaved={next => setData(current => current ? { ...current, settings: next } : current)} />}
      <div className="price-book-stats"><span><b>{items.filter(item => item.active).length.toLocaleString()}</b> active parts</span><span><b>{items.filter(item => item.active && effectiveSell(item, settings) == null).length.toLocaleString()}</b> without a price</span></div>
    </div>

    <div className="dashboard-toolbar price-book-toolbar">
      <label className="search-box"><input type="search" placeholder="Search part #, manufacturer, model, description…" value={search} onChange={event => { setSearch(event.target.value); setLimit(PAGE_SIZE); }} aria-label="Search price book" /></label>
      <select value={category} onChange={event => { setCategory(event.target.value); setLimit(PAGE_SIZE); }} aria-label="Filter by category"><option value="">All categories</option>{categories.map(name => <option key={name} value={name}>{name}</option>)}</select>
      <label className="price-book-check"><input type="checkbox" checked={showInactive} onChange={event => setShowInactive(event.target.checked)} /> Show inactive</label>
      <button type="button" className="action-button secondary" disabled={!items.length} onClick={() => download(`${activeWorkspace?.name || "price-book"}-price-book.csv`.replace(/[^a-z0-9_.-]+/gi, "-"), exportPriceBookCsv(filtered))}>↓ Export CSV</button>
    </div>

    <section className="panel price-book-panel">
      {loading ? <div className="loading-line" /> : !items.length ? <div className="panel-empty"><b>Your price book is empty</b>{data?.canManage ? "Add parts one at a time, or import a CSV exported from SME, your distributor, or a spreadsheet." : "An owner or admin can add parts and prices."}</div> : <div className="report-table-wrap"><table className="report-table price-book-table">
        <thead><tr><th>Part #</th><th>Manufacturer / model</th><th>Description</th><th>Category</th><th className="numeric">Cost</th><th className="numeric">Sell</th><th className="numeric">Margin</th><th className="numeric">Labor hrs</th><th>Takeoff / also matches</th>{data?.canManage && <th><span className="sr-only">Actions</span></th>}</tr></thead>
        <tbody>{filtered.slice(0, limit).map(item => { const sell = effectiveSell(item, settings); const margin = marginPercent(item.unitCost, sell); return <tr key={item.id} className={item.active ? "" : "inactive"}>
          <td><b>{item.partNumber || "—"}</b></td>
          <td>{item.manufacturer || "—"}<small>{item.model}</small></td>
          <td>{item.description || "—"}{!item.active && <small>Inactive</small>}</td>
          <td>{item.category || "—"}</td>
          <td className="numeric">{money(item.unitCost)}</td>
          <td className="numeric">{money(sell)}{item.unitSell == null && sell != null && <small title="Calculated from cost and the default markup">+{settings.defaultMarkupPercent ?? 0}% markup</small>}</td>
          <td className="numeric">{margin == null ? "—" : `${margin}%`}</td>
          <td className="numeric">{item.laborHours ?? "—"}</td>
          <td>{item.takeoffDevice || "—"}</td>
          {data?.canManage && <td><button type="button" className="print-duplicate" onClick={() => setEditing(item)}>Edit</button></td>}
        </tr>; })}</tbody>
      </table>
      {!filtered.length && <div className="panel-empty"><b>No matching parts</b>Try a different search or category.</div>}
      {filtered.length > limit && <div className="price-book-more"><button type="button" className="action-button secondary" onClick={() => setLimit(value => value + PAGE_SIZE)}>Show more ({(filtered.length - limit).toLocaleString()} remaining)</button></div>}
      </div>}
    </section>

    {editing && <ItemModal workspaceId={workspaceId} item={editing === "new" ? null : editing} settings={settings} categories={categories} onClose={() => setEditing(null)} onSaved={saved} />}
    {importing && <ImportModal workspaceId={workspaceId} onClose={() => setImporting(false)} onTemplate={() => download("price-book-template.csv", toCsv([EXPORT_HEADERS, ["HID-920PTNNEK00000", "HID", "Signo 20", "Signo 20 mullion reader", "Access", "ADI", "ea", "210.00", "315.00", "1.5", "Mullion Reader", "", "true"]]))} onImported={message => { setImporting(false); setNotice(message); void load(workspaceId); }} />}
  </div>;
}

function SettingsForm({ workspaceId, settings, editable, onSaved }: { workspaceId: string; settings: PriceBookSettings; editable: boolean; onSaved: (settings: PriceBookSettings) => void }) {
  const [laborRate, setLaborRate] = useState(settings.laborRate == null ? "" : String(settings.laborRate));
  const [markup, setMarkup] = useState(settings.defaultMarkupPercent == null ? "" : String(settings.defaultMarkupPercent));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const dirty = laborRate !== (settings.laborRate == null ? "" : String(settings.laborRate)) || markup !== (settings.defaultMarkupPercent == null ? "" : String(settings.defaultMarkupPercent));
  async function submit(event: FormEvent) {
    event.preventDefault(); if (!dirty || saving) return;
    setSaving(true); setError("");
    try {
      const response = await fetch(`/api/workspaces/${workspaceId}/price-book`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ laborRate, defaultMarkupPercent: markup }) });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Pricing settings could not be saved.");
      onSaved(payload.settings);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Pricing settings could not be saved."); }
    finally { setSaving(false); }
  }
  return <form className="price-book-settings-form" onSubmit={submit}>
    <label className="form-field"><span>Labor rate ($/hour)</span><input type="number" min="0" max="10000" step="0.01" inputMode="decimal" placeholder="Not set" value={laborRate} disabled={!editable || saving} onChange={event => setLaborRate(event.target.value)} /></label>
    <label className="form-field"><span>Default markup (%)</span><input type="number" min="0" max="1000" step="0.1" inputMode="decimal" placeholder="0" value={markup} disabled={!editable || saving} onChange={event => setMarkup(event.target.value)} /></label>
    {editable && <button className="action-button secondary" disabled={!dirty || saving}>{saving ? "Saving…" : "Save"}</button>}
    {error && <p className="price-book-error" role="alert">{error}</p>}
  </form>;
}

function ItemModal({ workspaceId, item, settings, categories, onClose, onSaved }: { workspaceId: string; item: PriceBookItem | null; settings: PriceBookSettings; categories: string[]; onClose: () => void; onSaved: (item: PriceBookItem | null, removedId?: string) => void }) {
  const [form, setForm] = useState(() => ({
    partNumber: item?.partNumber ?? "", manufacturer: item?.manufacturer ?? "", model: item?.model ?? "", description: item?.description ?? "", category: item?.category ?? "", vendor: item?.vendor ?? "", unit: item?.unit ?? "ea",
    unitCost: item?.unitCost == null ? "" : String(item.unitCost), unitSell: item?.unitSell == null ? "" : String(item.unitSell), laborHours: item?.laborHours == null ? "" : String(item.laborHours), takeoffDevice: item?.takeoffDevice ?? "", notes: item?.notes ?? "", active: item?.active ?? true,
  }));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const set = (field: keyof typeof form) => (event: ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setForm(current => ({ ...current, [field]: event.target.type === "checkbox" ? (event.target as HTMLInputElement).checked : event.target.value }));
  const cost = form.unitCost === "" ? null : Number(form.unitCost);
  const sell = form.unitSell === "" ? effectiveSell({ unitCost: cost, unitSell: null }, settings) : Number(form.unitSell);
  const margin = marginPercent(cost, sell);

  async function request(method: "POST" | "PATCH" | "DELETE") {
    setSaving(true); setError("");
    try {
      const url = item ? `/api/workspaces/${workspaceId}/price-book/${item.id}` : `/api/workspaces/${workspaceId}/price-book`;
      const response = await fetch(url, { method, headers: { "content-type": "application/json" }, body: method === "DELETE" ? undefined : JSON.stringify({ item: form }) });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "The part could not be saved.");
      onSaved(method === "DELETE" ? null : payload.item, item?.id);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The part could not be saved."); setSaving(false); }
  }

  return <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <form className="modal price-book-modal" onSubmit={event => { event.preventDefault(); void request(item ? "PATCH" : "POST"); }}>
      <div className="modal-head"><div><p className="page-kicker">Price book</p><h2>{item ? "Edit part" : "Add part"}</h2></div><button className="icon-button" type="button" onClick={onClose} aria-label="Close">×</button></div>
      <div className="form-grid">
        <div className="form-field"><label htmlFor="pb-part">Part number</label><input id="pb-part" value={form.partNumber} onChange={set("partNumber")} maxLength={80} autoFocus /></div>
        <div className="form-field"><label htmlFor="pb-category">Category</label><input id="pb-category" list="pb-categories" value={form.category} onChange={set("category")} maxLength={60} /><datalist id="pb-categories">{categories.map(name => <option key={name} value={name} />)}</datalist></div>
        <div className="form-field"><label htmlFor="pb-mfr">Manufacturer</label><input id="pb-mfr" value={form.manufacturer} onChange={set("manufacturer")} maxLength={80} /></div>
        <div className="form-field"><label htmlFor="pb-model">Model</label><input id="pb-model" value={form.model} onChange={set("model")} maxLength={120} /></div>
        <div className="form-field full"><label htmlFor="pb-description">Description</label><input id="pb-description" value={form.description} onChange={set("description")} maxLength={240} /></div>
        <div className="form-field"><label htmlFor="pb-cost">Unit cost ($)</label><input id="pb-cost" type="number" min="0" step="0.01" inputMode="decimal" value={form.unitCost} onChange={set("unitCost")} /></div>
        <div className="form-field"><label htmlFor="pb-sell">Unit sell ($)</label><input id="pb-sell" type="number" min="0" step="0.01" inputMode="decimal" value={form.unitSell} onChange={set("unitSell")} placeholder={sell != null && form.unitSell === "" ? `${sell.toFixed(2)} from markup` : ""} /><small>{margin == null ? "Leave blank to use cost plus the default markup." : `${margin}% margin`}</small></div>
        <div className="form-field"><label htmlFor="pb-labor">Labor hours per unit</label><input id="pb-labor" type="number" min="0" step="0.05" inputMode="decimal" value={form.laborHours} onChange={set("laborHours")} /></div>
        <div className="form-field"><label htmlFor="pb-unit">Unit</label><input id="pb-unit" value={form.unit} onChange={set("unit")} maxLength={20} placeholder="ea, ft, box…" /></div>
        <div className="form-field"><label htmlFor="pb-vendor">Vendor</label><input id="pb-vendor" value={form.vendor} onChange={set("vendor")} maxLength={80} /></div>
        <div className="form-field full"><label htmlFor="pb-takeoff">Takeoff device / also matches</label><input id="pb-takeoff" list="pb-takeoff-devices" value={form.takeoffDevice} onChange={set("takeoffDevice")} maxLength={1000} placeholder="e.g. Fixed Dome; Signo 20" /><datalist id="pb-takeoff-devices">{takeoffDevices.map(name => <option key={name} value={name} />)}</datalist><small>Job names this part prices, separated by “;”. Use a generic device (Fixed Dome) to price icons with no model, or the model name shown on prints (Signo 20) when it differs from your part number. The Link button on a project estimate adds these for you.</small></div>
        <div className="form-field full"><label htmlFor="pb-notes">Notes</label><textarea id="pb-notes" rows={2} value={form.notes} onChange={set("notes")} maxLength={1000} /></div>
        <label className="price-book-check full"><input type="checkbox" checked={form.active} onChange={set("active")} /> Active (inactive parts are kept but not used for pricing)</label>
      </div>
      {error && <div className="error-banner" style={{ margin: "0 24px" }}>{error}</div>}
      <div className="modal-actions">
        {item && <button className="action-button danger" type="button" disabled={saving} onClick={() => { if (confirm(`Delete ${item.partNumber || item.model || item.description} from the price book?`)) void request("DELETE"); }} style={{ marginRight: "auto" }}>Delete</button>}
        <button className="action-button secondary" type="button" onClick={onClose}>Cancel</button>
        <button className="action-button" disabled={saving}>{saving ? "Saving…" : item ? "Save part" : "Add part"}</button>
      </div>
    </form>
  </div>;
}

function ImportModal({ workspaceId, onClose, onTemplate, onImported }: { workspaceId: string; onClose: () => void; onTemplate: () => void; onImported: (message: string) => void }) {
  const [preview, setPreview] = useState<(ImportPreview & { fileName: string }) | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    setError(""); setPreview(null);
    if (!file) return;
    if (!/\.(csv|txt)$/i.test(file.name)) { setError("Choose a .csv file. In Excel or SME, use Save As / Export → CSV."); return; }
    try {
      const result = prepareImport(await file.text());
      if (result.mapping.partNumber == null && result.mapping.model == null && result.mapping.description == null) throw new Error("No Part Number, Model, or Description column was found. Check that the first row contains column headings.");
      setPreview({ ...result, fileName: file.name });
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The file could not be read."); }
  }

  async function submit() {
    if (!preview?.items.length) return;
    setSaving(true); setError("");
    try {
      const response = await fetch(`/api/workspaces/${workspaceId}/price-book`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ items: preview.items, fields: Object.keys(preview.mapping) }) });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "The import could not be completed.");
      onImported(`Imported ${preview.fileName}: ${payload.added} added, ${payload.updated} updated${preview.skipped ? `, ${preview.skipped} blank rows skipped` : ""}${payload.merged ? `, ${payload.merged} duplicate rows combined` : ""}.`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The import could not be completed."); setSaving(false); }
  }

  const mapped = preview ? IMPORT_FIELDS.filter(({ field }) => preview.mapping[field] != null) : [];
  return <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget && !saving) onClose(); }}>
    <div className="modal price-book-modal" role="dialog" aria-modal="true" aria-labelledby="pb-import-title">
      <div className="modal-head"><div><p className="page-kicker">Price book</p><h2 id="pb-import-title">Import parts from CSV</h2></div><button className="icon-button" type="button" onClick={onClose} aria-label="Close" disabled={saving}>×</button></div>
      <div className="price-book-import">
        <p>Export your parts list from SME, a distributor, or Excel as CSV. Columns are matched by heading (Part Number, Manufacturer, Model, Description, Cost, Sell/Price, Labor Hours, Category, Vendor…). Rows whose part number (or manufacturer + model) already exists update that part instead of adding a duplicate, and only the columns in your file are changed. A cost-only vendor sheet keeps your sell prices, labor hours, and job links.</p>
        <p><button type="button" className="print-duplicate" onClick={onTemplate}>Download a template CSV</button></p>
        <input type="file" accept=".csv,text/csv" onChange={event => void choose(event)} disabled={saving} />
        {preview && <>
          <div className="price-book-import-summary"><b>{preview.items.length.toLocaleString()}</b> parts ready to import{preview.skipped ? ` · ${preview.skipped} rows without a part number, model, or description will be skipped` : ""}</div>
          <div className="price-book-mapping">{mapped.map(({ field, label }) => <span key={field}><b>{label}</b> ← {preview.headers[preview.mapping[field]!]}</span>)}</div>
          {preview.headers.length > mapped.length && <small>Ignored columns: {preview.headers.filter((_, index) => !Object.values(preview.mapping).includes(index)).join(", ")}</small>}
          <div className="report-table-wrap"><table className="report-table"><thead><tr><th>Part #</th><th>Manufacturer</th><th>Model</th><th>Description</th><th className="numeric">Cost</th><th className="numeric">Sell</th><th className="numeric">Labor</th></tr></thead><tbody>{preview.items.slice(0, 5).map((item, index) => <tr key={index}><td>{item.partNumber}</td><td>{item.manufacturer}</td><td>{item.model}</td><td>{item.description}</td><td className="numeric">{money(item.unitCost)}</td><td className="numeric">{money(item.unitSell)}</td><td className="numeric">{item.laborHours ?? "—"}</td></tr>)}</tbody></table></div>
        </>}
      </div>
      {error && <div className="error-banner" style={{ margin: "0 24px" }}>{error}</div>}
      <div className="modal-actions"><button className="action-button secondary" type="button" onClick={onClose} disabled={saving}>Cancel</button><button className="action-button" type="button" disabled={saving || !preview?.items.length} onClick={() => void submit()}>{saving ? "Importing…" : `Import ${preview?.items.length.toLocaleString() ?? ""} parts`}</button></div>
    </div>
  </div>;
}
