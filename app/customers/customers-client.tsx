"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import type { ProjectRole } from "@/app/lib/access";
import { customerSummary, searchCustomers, type Customer, type CustomerInput } from "@/app/lib/customers";
import { siteLabel, type CustomerSite, type CustomerSiteInput } from "@/app/lib/customer-sites";
import { TICKET_STATUS_LABELS, type TicketStatus } from "@/app/lib/service-tickets";

type Workspace = { id: string; name: string; role: ProjectRole };
type Job = { id: string; siteId: string | null; name: string; siteName: string; address: string; status: string; createdAt: number; updatedAt: number };
type ProjectSummary = { id: string; organizationId: string | null; customerId: string | null; name: string; siteName: string };

async function readJson(response: Response, fallback: string) {
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || fallback);
  return payload;
}
const dateText = (value: number | null) => value ? new Date(value).toLocaleDateString() : "—";

export function CustomersClient() {
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [workspaceId, setWorkspaceId] = useState("");
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [canManage, setCanManage] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [selectedId, setSelectedId] = useState("");
  const [editing, setEditing] = useState<Customer | "new" | null>(null);

  useEffect(() => {
    const task = window.setTimeout(async () => {
      try {
        const payload = await readJson(await fetch("/api/workspaces", { cache: "no-store" }), "Company workspaces could not be loaded.");
        setWorkspaces(payload.workspaces); setWorkspaceId(payload.workspaces[0]?.id || "");
        if (!payload.workspaces.length) setLoading(false);
      } catch (cause) { setError(cause instanceof Error ? cause.message : "Company workspaces could not be loaded."); setLoading(false); }
    }, 0);
    return () => window.clearTimeout(task);
  }, []);

  const load = useCallback(async (id: string) => {
    if (!id) return;
    setLoading(true); setError("");
    try {
      const payload = await readJson(await fetch(`/api/workspaces/${id}/customers`, { cache: "no-store" }), "Customers could not be loaded.");
      setCustomers(payload.customers); setCanManage(payload.canManage);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Customers could not be loaded."); setCustomers([]); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { const task = window.setTimeout(() => void load(workspaceId), 0); return () => window.clearTimeout(task); }, [workspaceId, load]);

  const visible = useMemo(() => searchCustomers(customers.filter(customer => showArchived || !customer.archived), query), [customers, query, showArchived]);
  const selected = customers.find(customer => customer.id === selectedId) || null;

  function saved(customer: Customer) {
    setCustomers(current => {
      const exists = current.some(entry => entry.id === customer.id);
      const next = exists ? current.map(entry => entry.id === customer.id ? { ...entry, ...customer } : entry) : [...current, customer];
      return next.sort((a, b) => a.name.localeCompare(b.name));
    });
    setEditing(null); setSelectedId(customer.id);
  }

  return <div className="app-main">
    <div className="page-title-row">
      <div><p className="page-kicker">Customers &amp; jobs</p><h1 className="page-title">Customers</h1><p className="page-subtitle">Every project is filed under a customer. Open a customer to see all of their jobs.</p></div>
      {canManage && <div className="page-actions"><button className="action-button" type="button" onClick={() => setEditing("new")}>＋ Add customer</button></div>}
    </div>
    {error && <div className="error-banner" role="alert">{error}</div>}

    <div className="dashboard-toolbar">
      {workspaces.length > 1 && <label className="workspace-filter"><span className="sr-only">Company workspace</span><select value={workspaceId} onChange={event => { setWorkspaceId(event.target.value); setSelectedId(""); }}>{workspaces.map(workspace => <option key={workspace.id} value={workspace.id}>{workspace.name}</option>)}</select></label>}
      <label className="search-box"><span className="sr-only">Search customers</span><input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search by name, contact, phone, email, address…" /></label>
      <label className="price-book-check"><input type="checkbox" checked={showArchived} onChange={event => setShowArchived(event.target.checked)} /> Show archived</label>
      <span className="toolbar-meta">{visible.length} {visible.length === 1 ? "customer" : "customers"}</span>
    </div>

    {selected
      ? <CustomerDetail key={selected.id} workspaceId={workspaceId} customer={selected} canManage={canManage} onBack={() => setSelectedId("")} onEdit={() => setEditing(selected)} onChanged={saved} />
      : <section className="panel">
          {loading ? <div className="loading-line" /> : !customers.length ? <div className="panel-empty"><b>No customers yet</b>{canManage ? "Add a customer here, or create one while starting a new project." : "An owner, admin, or designer can add customers."}</div>
          : !visible.length ? <div className="panel-empty"><b>No matching customers</b>Try a different search.</div>
          : <div className="report-table-wrap"><table className="report-table">
              <thead><tr><th>Customer</th><th>Contact</th><th className="numeric">Jobs</th><th>Last activity</th></tr></thead>
              <tbody>{visible.map(customer => <tr key={customer.id} style={{ cursor: "pointer", opacity: customer.archived ? .6 : 1 }} onClick={() => setSelectedId(customer.id)}>
                <td><button type="button" className="print-duplicate" style={{ fontWeight: 700 }} onClick={event => { event.stopPropagation(); setSelectedId(customer.id); }}>{customer.name}</button>{customer.archived && <small>Archived</small>}</td>
                <td>{customerSummary(customer) || "—"}</td>
                <td className="numeric"><b>{customer.jobCount}</b></td>
                <td>{dateText(customer.lastJobAt)}</td>
              </tr>)}</tbody>
            </table></div>}
        </section>}

    {editing && <CustomerModal workspaceId={workspaceId} customer={editing === "new" ? null : editing} onClose={() => setEditing(null)} onSaved={saved} />}
  </div>;
}

function CustomerDetail({ workspaceId, customer, canManage, onBack, onEdit, onChanged }: { workspaceId: string; customer: Customer; canManage: boolean; onBack: () => void; onEdit: () => void; onChanged: (customer: Customer) => void }) {
  const [jobs, setJobs] = useState<Job[] | null>(null);
  const [sites, setSites] = useState<CustomerSite[]>([]);
  const [tickets, setTickets] = useState<{ id: string; number: string; title: string; status: TicketStatus; siteId: string | null; siteName: string; createdAt: number; deviceLabel: string }[]>([]);
  const [canOpenCalls, setCanOpenCalls] = useState(false);
  const [editingSite, setEditingSite] = useState<CustomerSite | "new" | null>(null);
  const [showArchivedSites, setShowArchivedSites] = useState(false);
  const [unassigned, setUnassigned] = useState<ProjectSummary[]>([]);
  const [attachId, setAttachId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const [detail, list] = await Promise.all([
        readJson(await fetch(`/api/workspaces/${workspaceId}/customers/${customer.id}`, { cache: "no-store" }), "The customer could not be loaded."),
        canManage ? readJson(await fetch("/api/projects", { cache: "no-store" }), "Projects could not be loaded.") : Promise.resolve({ projects: [] }),
      ]);
      setJobs(detail.jobs); setSites(detail.sites || []);
      // Service history for this customer. A failure here should not hide the rest of the page.
      try {
        const service = await readJson(await fetch(`/api/workspaces/${workspaceId}/tickets?customerId=${encodeURIComponent(customer.id)}`, { cache: "no-store" }), "Service calls could not be loaded.");
        setTickets(service.tickets || []); setCanOpenCalls(Boolean(service.canCreate));
      } catch { setTickets([]); }
      setUnassigned((list.projects as ProjectSummary[]).filter(project => project.organizationId === workspaceId && !project.customerId));
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The customer could not be loaded."); setJobs([]); }
  }, [workspaceId, customer.id, canManage]);
  useEffect(() => { const task = window.setTimeout(() => void load(), 0); return () => window.clearTimeout(task); }, [load]);

  async function setProjectCustomer(projectId: string, customerId: string | null) {
    setBusy(true); setError("");
    try {
      await readJson(await fetch(`/api/projects/${projectId}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ customerId }) }), "The project could not be updated.");
      setAttachId("");
      await load();
      const count = (jobs?.length ?? 0) + (customerId ? 1 : -1);
      onChanged({ ...customer, jobCount: Math.max(0, count), lastJobAt: Date.now() });
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The project could not be updated."); }
    finally { setBusy(false); }
  }

  async function toggleArchived() {
    if (!customer.archived && !window.confirm(`Archive ${customer.name}? Their jobs are kept, but they won't appear when starting new projects. You can restore them anytime.`)) return;
    setBusy(true); setError("");
    try {
      const payload = await readJson(await fetch(`/api/workspaces/${workspaceId}/customers/${customer.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ archived: !customer.archived }) }), "The customer could not be updated.");
      onChanged(payload.customer);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The customer could not be updated."); }
    finally { setBusy(false); }
  }

  async function toggleSiteArchived(site: CustomerSite) {
    if (!site.archived && !window.confirm(`Archive ${siteLabel(site)}? Its jobs are kept, but it won't be offered for new projects.`)) return;
    setBusy(true); setError("");
    try {
      await readJson(await fetch(`/api/workspaces/${workspaceId}/customers/${customer.id}/sites/${site.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ archived: !site.archived }) }), "The site could not be updated.");
      await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The site could not be updated."); }
    finally { setBusy(false); }
  }

  const newProjectHref = `/dashboard?new=1&workspace=${encodeURIComponent(workspaceId)}&customer=${encodeURIComponent(customer.id)}`;
  const newCallHref = `/service?new=1&workspace=${encodeURIComponent(workspaceId)}&customer=${encodeURIComponent(customer.id)}`;
  const shownSites = sites.filter(site => showArchivedSites || !site.archived);
  const archivedSiteCount = sites.filter(site => site.archived).length;
  const siteName = (id: string | null) => { const site = id ? sites.find(item => item.id === id) : null; return site ? siteLabel(site) : ""; };
  return <section className="panel" style={{ padding: 20 }}>
    <button type="button" className="detail-back" onClick={onBack} style={{ background: "none", border: 0, padding: 0, cursor: "pointer", color: "inherit" }}>← All customers</button>
    <div className="page-title-row" style={{ marginTop: 8 }}>
      <div>
        <h2 style={{ margin: 0 }}>{customer.name}{customer.archived && <small> · Archived</small>}</h2>
        <p style={{ margin: "6px 0 0" }}>{customerSummary(customer) || "No contact details yet."}</p>
        {customer.address && <p style={{ margin: "4px 0 0", whiteSpace: "pre-line" }}>{customer.address}</p>}
        {customer.notes && <p style={{ margin: "8px 0 0", whiteSpace: "pre-line", opacity: .8 }}>{customer.notes}</p>}
      </div>
      {canManage && <div className="page-actions">
        {!customer.archived && <Link className="action-button" href={newProjectHref}>＋ New project</Link>}
        <button type="button" className="action-button secondary" onClick={onEdit} disabled={busy}>Edit</button>
        <button type="button" className="action-button secondary" onClick={() => void toggleArchived()} disabled={busy}>{customer.archived ? "Restore" : "Archive"}</button>
      </div>}
    </div>
    {error && <div className="error-banner" role="alert">{error}</div>}

    <div className="customer-section-head"><h3>Sites</h3>{canManage && !customer.archived && <button type="button" className="action-button secondary" onClick={() => setEditingSite("new")} disabled={busy}>＋ Add site</button>}</div>
    {jobs == null ? null : shownSites.length ? <div className="site-grid">{shownSites.map(site => <article key={site.id} className="site-card" data-archived={site.archived}>
      <div><b>{siteLabel(site)}</b>{site.archived && <small> · Archived</small>}</div>
      {site.name && site.address && <p>{site.address}</p>}
      {(site.contactName || site.phone) && <p>{[site.contactName, site.phone].filter(Boolean).join(" · ")}</p>}
      {site.notes && <p className="site-notes">{site.notes}</p>}
      <div className="site-card-foot"><span>{site.jobCount} {site.jobCount === 1 ? "job" : "jobs"}</span>
        {canManage && <span>
          {!site.archived && !customer.archived && <Link className="print-duplicate" href={`${newProjectHref}&site=${encodeURIComponent(site.id)}`}>New project</Link>}
          {!site.archived && !customer.archived && <Link className="print-duplicate" href={`${newCallHref}&site=${encodeURIComponent(site.id)}`}>Service call</Link>}
          <button type="button" className="print-duplicate" disabled={busy} onClick={() => setEditingSite(site)}>Edit</button>
          <button type="button" className="print-duplicate" disabled={busy} onClick={() => void toggleSiteArchived(site)}>{site.archived ? "Restore" : "Archive"}</button>
        </span>}
      </div>
    </article>)}</div> : <div className="panel-empty"><b>No sites yet</b>{canManage && !customer.archived ? "Add each building or location you work at. New projects are filed at a site automatically from their site name and address." : ""}</div>}
    {!!archivedSiteCount && <label className="price-book-check" style={{ marginTop: 8 }}><input type="checkbox" checked={showArchivedSites} onChange={event => setShowArchivedSites(event.target.checked)} /> Show {archivedSiteCount} archived {archivedSiteCount === 1 ? "site" : "sites"}</label>}

    <div className="customer-section-head"><h3>Service calls</h3>{canOpenCalls && !customer.archived && <Link className="action-button secondary" href={newCallHref}>＋ New service call</Link>}</div>
    {jobs == null ? null : tickets.length ? <div className="home-list customer-tickets">{tickets.map(ticket => <Link key={ticket.id} href={`/service/${workspaceId}/${ticket.id}`}>
      <span className="home-list-main"><span className="proposal-list-top"><span className="ticket-chip" data-status={ticket.status}>{TICKET_STATUS_LABELS[ticket.status]}</span><em>{ticket.number}</em></span><b>{ticket.title}</b><small>{[ticket.siteName, ticket.deviceLabel].filter(Boolean).join(" · ") || "No site"}</small></span>
      <span className="home-list-side"><small>{dateText(ticket.createdAt)}</small></span>
    </Link>)}</div> : <div className="panel-empty"><b>No service calls yet</b>Service calls for this customer and their sites show up here.</div>}

    <h3 style={{ marginTop: 20 }}>Jobs</h3>
    {jobs == null ? <div className="loading-line" /> : jobs.length ? <div className="report-table-wrap"><table className="report-table">
      <thead><tr><th>Project</th><th>Site</th><th>Status</th><th>Updated</th>{canManage && <th><span className="sr-only">Actions</span></th>}</tr></thead>
      <tbody>{jobs.map(job => <tr key={job.id}>
        <td><Link href={`/projects/${job.id}`}><b>{job.name}</b></Link></td>
        <td>{siteName(job.siteId) || job.siteName || job.address || "—"}</td>
        <td>{job.status === "STORED" ? "Stored" : "Active"}</td>
        <td>{dateText(job.updatedAt)}</td>
        {canManage && <td><button type="button" className="print-duplicate" disabled={busy} onClick={() => { if (window.confirm(`Remove “${job.name}” from ${customer.name}? The project itself is not changed.`)) void setProjectCustomer(job.id, null); }}>Remove</button></td>}
      </tr>)}</tbody>
    </table></div> : <div className="panel-empty"><b>No jobs yet</b>{canManage && !customer.archived ? "Start a new project for this customer, or file an existing project below." : ""}</div>}

    {canManage && !customer.archived && !!unassigned.length && <div className="form-field" style={{ marginTop: 16, maxWidth: 520 }}>
      <label htmlFor="attach-project">File an existing project under {customer.name}</label>
      <div style={{ display: "flex", gap: 8 }}>
        <select id="attach-project" value={attachId} onChange={event => setAttachId(event.target.value)} disabled={busy} style={{ flex: 1 }}><option value="">Choose a project without a customer…</option>{unassigned.map(project => <option key={project.id} value={project.id}>{project.name}{project.siteName ? ` · ${project.siteName}` : ""}</option>)}</select>
        <button type="button" className="action-button secondary" disabled={!attachId || busy} onClick={() => void setProjectCustomer(attachId, customer.id)}>Add</button>
      </div>
      <small>{unassigned.length} {unassigned.length === 1 ? "project has" : "projects have"} no customer yet.</small>
    </div>}
    {editingSite && <SiteModal workspaceId={workspaceId} customer={customer} site={editingSite === "new" ? null : editingSite} onClose={() => setEditingSite(null)} onSaved={() => { setEditingSite(null); void load(); }} />}
  </section>;
}

function SiteModal({ workspaceId, customer, site, onClose, onSaved }: { workspaceId: string; customer: Customer; site: CustomerSite | null; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState<CustomerSiteInput>(() => ({ name: site?.name ?? "", address: site?.address ?? "", contactName: site?.contactName ?? "", phone: site?.phone ?? "", notes: site?.notes ?? "" }));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const set = (field: keyof CustomerSiteInput) => (event: { target: { value: string } }) => setForm(current => ({ ...current, [field]: event.target.value }));

  async function submit(event: FormEvent) {
    event.preventDefault(); setSaving(true); setError("");
    try {
      const base = `/api/workspaces/${workspaceId}/customers/${customer.id}/sites`;
      await readJson(await fetch(site ? `${base}/${site.id}` : base, { method: site ? "PATCH" : "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ site: form }) }), "The site could not be saved.");
      onSaved();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The site could not be saved."); setSaving(false); }
  }

  return <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <form className="modal" onSubmit={submit}>
      <div className="modal-head"><div><p className="page-kicker">{customer.name}</p><h2>{site ? "Edit site" : "Add site"}</h2></div><button className="icon-button" type="button" onClick={onClose} aria-label="Close">×</button></div>
      <div className="form-grid">
        <div className="form-field full"><label htmlFor="s-name">Site name</label><input id="s-name" value={form.name} onChange={set("name")} maxLength={120} placeholder="North Clinic" autoFocus /></div>
        <div className="form-field full"><label htmlFor="s-address">Address</label><input id="s-address" value={form.address} onChange={set("address")} maxLength={220} placeholder="123 Main Street, City, State" /><small>Enter a name, an address, or both.{site && site.jobCount ? ` Changes also update the ${site.jobCount === 1 ? "job" : `${site.jobCount} jobs`} at this site.` : ""}</small></div>
        <div className="form-field"><label htmlFor="s-contact">Site contact</label><input id="s-contact" value={form.contactName} onChange={set("contactName")} maxLength={120} placeholder="Facilities manager" /></div>
        <div className="form-field"><label htmlFor="s-phone">Site phone</label><input id="s-phone" type="tel" value={form.phone} onChange={set("phone")} maxLength={40} /></div>
        <div className="form-field full"><label htmlFor="s-notes">Access notes</label><textarea id="s-notes" rows={3} value={form.notes} onChange={set("notes")} maxLength={2000} placeholder="Gate code, hours, where the panel and IDF are…" /></div>
      </div>
      {error && <div className="error-banner" style={{ margin: "0 24px" }} role="alert">{error}</div>}
      <div className="modal-actions"><button type="button" className="action-button secondary" onClick={onClose}>Cancel</button><button className="action-button" disabled={saving || (!form.name.trim() && !form.address.trim())}>{saving ? "Saving…" : site ? "Save site" : "Add site"}</button></div>
    </form>
  </div>;
}

function CustomerModal({ workspaceId, customer, onClose, onSaved }: { workspaceId: string; customer: Customer | null; onClose: () => void; onSaved: (customer: Customer) => void }) {
  const [form, setForm] = useState<CustomerInput>(() => ({ name: customer?.name ?? "", contactName: customer?.contactName ?? "", email: customer?.email ?? "", phone: customer?.phone ?? "", address: customer?.address ?? "", notes: customer?.notes ?? "" }));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const set = (field: keyof CustomerInput) => (event: { target: { value: string } }) => setForm(current => ({ ...current, [field]: event.target.value }));

  async function submit(event: FormEvent) {
    event.preventDefault(); setSaving(true); setError("");
    try {
      const url = customer ? `/api/workspaces/${workspaceId}/customers/${customer.id}` : `/api/workspaces/${workspaceId}/customers`;
      const payload = await readJson(await fetch(url, { method: customer ? "PATCH" : "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ customer: form }) }), "The customer could not be saved.");
      onSaved(payload.customer);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The customer could not be saved."); setSaving(false); }
  }

  return <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <form className="modal" onSubmit={submit}>
      <div className="modal-head"><div><p className="page-kicker">Customers</p><h2>{customer ? "Edit customer" : "Add customer"}</h2></div><button className="icon-button" type="button" onClick={onClose} aria-label="Close">×</button></div>
      <div className="form-grid">
        <div className="form-field full"><label htmlFor="c-name">Customer name *</label><input id="c-name" value={form.name} onChange={set("name")} maxLength={120} required autoFocus /></div>
        <div className="form-field"><label htmlFor="c-contact">Contact name &amp; title</label><input id="c-contact" value={form.contactName} onChange={set("contactName")} maxLength={120} /></div>
        <div className="form-field"><label htmlFor="c-phone">Phone</label><input id="c-phone" type="tel" value={form.phone} onChange={set("phone")} maxLength={40} /></div>
        <div className="form-field full"><label htmlFor="c-email">Email</label><input id="c-email" type="email" value={form.email} onChange={set("email")} maxLength={120} /></div>
        <div className="form-field full"><label htmlFor="c-address">Billing address</label><textarea id="c-address" rows={2} value={form.address} onChange={set("address")} maxLength={240} /></div>
        <div className="form-field full"><label htmlFor="c-notes">Notes</label><textarea id="c-notes" rows={3} value={form.notes} onChange={set("notes")} maxLength={2000} placeholder="Gate codes, billing contact, preferred hours…" /></div>
      </div>
      {error && <div className="error-banner" style={{ margin: "0 24px" }} role="alert">{error}</div>}
      <div className="modal-actions"><button type="button" className="action-button secondary" onClick={onClose}>Cancel</button><button className="action-button" disabled={saving}>{saving ? "Saving…" : customer ? "Save customer" : "Add customer"}</button></div>
    </form>
  </div>;
}
