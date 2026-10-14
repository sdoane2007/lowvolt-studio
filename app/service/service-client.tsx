"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useMemo, useState } from "react";
import { siteLabel, type CustomerSite } from "@/app/lib/customer-sites";
import type { Customer } from "@/app/lib/customers";
import { TICKET_BILLING, TICKET_BILLING_LABELS, TICKET_PRIORITIES, TICKET_PRIORITY_LABELS, TICKET_STATUSES, TICKET_STATUS_LABELS, type TicketPriority, type TicketStatus } from "@/app/lib/service-tickets";

type Workspace = { id: string; name: string; role: string; canCreate: boolean; canManage: boolean };
type Ticket = { id: string; number: string; title: string; status: TicketStatus; priority: TicketPriority; deviceLabel: string; scheduledDate: string | null; returnDate: string | null; techEmails: string[]; customerId: string; customerName: string; siteName: string; workspaceId: string; workspaceName: string; createdAt: number; signedAt: number | null; total: number | null };
type Filter = "OPEN" | TicketStatus;
type NewRequest = { workspaceId: string; customerId: string; siteId: string };

const money = (value: number) => value.toLocaleString("en-US", { style: "currency", currency: "USD" });
const dateLabel = (value: string) => new Date(`${value}T12:00:00`).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });
const PRIORITY_ORDER: Record<TicketPriority, number> = { EMERGENCY: 0, HIGH: 1, NORMAL: 2, LOW: 3 };

/** All service calls: open ones by priority, then date. New calls start here or from a customer's page. */
export function ServiceClient({ userEmail }: { userEmail: string }) {
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [tickets, setTickets] = useState<Ticket[] | null>(null);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<Filter>("OPEN");
  const [mine, setMine] = useState(false);
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState<NewRequest | null>(null);

  useEffect(() => {
    const task = window.setTimeout(async () => {
      const params = new URLSearchParams(window.location.search);
      try {
        const response = await fetch("/api/tickets", { cache: "no-store" });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || "Service tickets could not be loaded.");
        setWorkspaces(payload.workspaces); setTickets(payload.tickets);
        if (params.get("new") === "1") {
          setCreating({ workspaceId: params.get("workspace") || payload.workspaces.find((workspace: Workspace) => workspace.canCreate)?.id || "", customerId: params.get("customer") || "", siteId: params.get("site") || "" });
          window.history.replaceState(null, "", window.location.pathname);
        }
      } catch (cause) { setError(cause instanceof Error ? cause.message : "Service tickets could not be loaded."); setTickets([]); }
    }, 0);
    return () => window.clearTimeout(task);
  }, []);

  const me = userEmail.toLowerCase();
  const scoped = useMemo(() => (tickets || []).filter((ticket) => !mine || ticket.techEmails.includes(me)), [tickets, mine, me]);
  const counts = useMemo(() => {
    const result = Object.fromEntries([["OPEN", 0], ...TICKET_STATUSES.map((status) => [status, 0])]) as Record<Filter, number>;
    for (const ticket of scoped) { result[ticket.status] += 1; if (ticket.status !== "COMPLETED") result.OPEN += 1; }
    return result;
  }, [scoped]);
  const visible = useMemo(() => {
    const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
    return scoped
      .filter((ticket) => filter === "OPEN" ? ticket.status !== "COMPLETED" : ticket.status === filter)
      .filter((ticket) => terms.every((term) => [ticket.number, ticket.title, ticket.customerName, ticket.siteName, ticket.deviceLabel].join(" ").toLowerCase().includes(term)))
      .sort((a, b) => filter === "COMPLETED" ? b.createdAt - a.createdAt : PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority] || (a.scheduledDate || "9999").localeCompare(b.scheduledDate || "9999") || b.createdAt - a.createdAt);
  }, [scoped, filter, query]);
  const canCreate = workspaces.some((workspace) => workspace.canCreate);

  return <div className="app-main">
    <div className="page-title-row">
      <div><h1 className="page-title">Service</h1></div>
      {canCreate && <div className="page-actions home-actions"><button type="button" className="action-button" onClick={() => setCreating({ workspaceId: workspaces.find((workspace) => workspace.canCreate)?.id || "", customerId: "", siteId: "" })}><b>＋</b> New service call</button></div>}
    </div>
    {error && <div className="error-banner" role="alert">{error}</div>}
    <div className="status-chips" role="group" aria-label="Filter tickets">
      <button type="button" aria-pressed={filter === "OPEN"} onClick={() => setFilter("OPEN")}>Open <span>{counts.OPEN}</span></button>
      {TICKET_STATUSES.map((status) => <button key={status} type="button" aria-pressed={filter === status} onClick={() => setFilter(status)}>{TICKET_STATUS_LABELS[status]} <span>{counts[status]}</span></button>)}
    </div>
    <div className="dashboard-toolbar">
      <label className="search-box"><span className="sr-only">Search tickets</span><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search by number, problem, customer, site, device…" /></label>
      <label className="price-book-check"><input type="checkbox" checked={mine} onChange={(event) => setMine(event.target.checked)} /> Assigned to me</label>
    </div>
    <section className="panel" style={{ marginTop: 14 }}>
      {tickets == null ? <div className="loading-line" /> : !visible.length
        ? <div className="panel-empty"><b>{tickets.length ? "No tickets here" : "No service calls yet"}</b>{tickets.length ? "Try another filter or search." : canCreate ? "Open a service call for a customer when they call in." : "Service calls you are assigned to show up here."}</div>
        : <div className="home-list proposal-list">{visible.map((ticket) => <Link key={ticket.id} href={`/service/${ticket.workspaceId}/${ticket.id}`}>
            <span className="home-list-main">
              <span className="proposal-list-top"><span className="ticket-chip" data-status={ticket.status}>{TICKET_STATUS_LABELS[ticket.status]}</span>{ticket.priority !== "NORMAL" && <span className="priority-chip" data-priority={ticket.priority}>{TICKET_PRIORITY_LABELS[ticket.priority]}</span>}<em>{ticket.number}</em>{ticket.signedAt && <em>· signed</em>}</span>
              <b>{ticket.title}</b>
              <small>{[ticket.customerName, ticket.siteName, ticket.deviceLabel].filter(Boolean).join(" · ")}</small>
            </span>
            <span className="home-list-side">
              <b>{ticket.status === "RETURN_TRIP" ? (ticket.returnDate ? `Return ${dateLabel(ticket.returnDate)}` : "Return trip") : ticket.scheduledDate ? dateLabel(ticket.scheduledDate) : "No date"}</b>
              <small>{ticket.total != null && ticket.status === "COMPLETED" ? money(ticket.total) : ticket.techEmails.length ? `${ticket.techEmails.length} assigned` : "Unassigned"}</small>
            </span>
          </Link>)}</div>}
    </section>
    {creating && <NewTicketModal workspaces={workspaces.filter((workspace) => workspace.canCreate)} request={creating} onClose={() => setCreating(null)} />}
  </div>;
}

type Crew = { email: string; displayName: string; role: string };

export function NewTicketModal({ workspaces, request, onClose }: { workspaces: Workspace[]; request: NewRequest; onClose: () => void }) {
  const router = useRouter();
  const [workspaceId, setWorkspaceId] = useState(request.workspaceId || workspaces[0]?.id || "");
  const [customers, setCustomers] = useState<Customer[] | null>(null);
  const [crew, setCrew] = useState<Crew[]>([]);
  const [customerId, setCustomerId] = useState(request.customerId);
  const [sites, setSites] = useState<CustomerSite[]>([]);
  const [siteId, setSiteId] = useState(request.siteId);
  // A caller who is not a customer yet: their details are saved as a new customer with the ticket.
  const [customerMode, setCustomerMode] = useState<"existing" | "new">("existing");
  const [newCustomer, setNewCustomer] = useState({ name: "", contactName: "", phone: "", email: "", address: "" });
  const [newSite, setNewSite] = useState({ name: "", address: "" });
  const [form, setForm] = useState({ title: "", problem: "", deviceLabel: "", priority: "NORMAL" as TicketPriority, billing: "BILLABLE", scheduledDate: "", techEmails: [] as string[] });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const workspace = workspaces.find((item) => item.id === workspaceId);

  useEffect(() => {
    let cancelled = false;
    const task = window.setTimeout(async () => {
      if (!workspaceId) return;
      try {
        const [customerPayload, ticketPayload] = await Promise.all([
          fetch(`/api/workspaces/${workspaceId}/customers`, { cache: "no-store" }).then((response) => response.json()),
          // Only the crew list is needed here; a customer id that matches nothing keeps the ticket list empty.
          fetch(`/api/workspaces/${workspaceId}/tickets?customerId=none`, { cache: "no-store" }).then((response) => response.json()),
        ]);
        if (cancelled) return;
        const active = ((customerPayload.customers || []) as Customer[]).filter((customer) => !customer.archived);
        setCustomers(active);
        if (!active.length) setCustomerMode("new");
        setCrew(ticketPayload.crew || []);
      } catch { if (!cancelled) setCustomers([]); }
    }, 0);
    return () => { cancelled = true; window.clearTimeout(task); };
  }, [workspaceId]);

  useEffect(() => {
    let cancelled = false;
    const task = window.setTimeout(async () => {
      if (!workspaceId || !customerId || customerMode === "new") { setSites([]); return; }
      try {
        const payload = await (await fetch(`/api/workspaces/${workspaceId}/customers/${customerId}/sites`, { cache: "no-store" })).json();
        if (cancelled) return;
        const active = ((payload.sites || []) as CustomerSite[]).filter((site) => !site.archived);
        setSites(active);
        setSiteId((current) => active.some((site) => site.id === current) ? current : active.length === 1 ? active[0].id : "");
      } catch { if (!cancelled) setSites([]); }
    }, 0);
    return () => { cancelled = true; window.clearTimeout(task); };
  }, [workspaceId, customerId, customerMode]);

  async function submit(event: FormEvent) {
    event.preventDefault(); setSaving(true); setError("");
    try {
      const customerPart = customerMode === "new" ? { newCustomer } : { customerId };
      // A typed site (new customer, or "＋ New site" for an existing one) is matched or created on the server.
      const sitePart = customerMode === "existing" && siteId ? { siteId } : (newSite.name.trim() || newSite.address.trim() ? { siteName: newSite.name, siteAddress: newSite.address } : {});
      const body = { ...customerPart, ...sitePart, title: form.title, problem: form.problem, deviceLabel: form.deviceLabel, priority: form.priority, ...(workspace?.canManage ? { billing: form.billing, scheduledDate: form.scheduledDate || null, techEmails: form.techEmails } : {}) };
      const response = await fetch(`/api/workspaces/${workspaceId}/tickets`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "The service call could not be created.");
      router.push(`/service/${workspaceId}/${payload.ticket.id}`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The service call could not be created."); setSaving(false); }
  }

  const set = (key: keyof typeof form, value: string | string[]) => setForm((current) => ({ ...current, [key]: value }));
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><form className="modal" onSubmit={submit}>
    <div className="modal-head"><div><p className="page-kicker">Service</p><h2>New service call</h2></div><button className="icon-button" type="button" onClick={onClose} aria-label="Close">×</button></div>
    <div className="form-grid">
      {workspaces.length > 1 && <div className="form-field full"><label htmlFor="t-ws">Company workspace</label><select id="t-ws" value={workspaceId} onChange={(event) => { setWorkspaceId(event.target.value); setCustomerId(""); }}>{workspaces.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></div>}
      <div className="form-field full"><label>Customer *</label>
        <div className="customer-mode" role="group" aria-label="Customer">
          <button type="button" aria-pressed={customerMode === "existing"} onClick={() => setCustomerMode("existing")}>Existing customer</button>
          <button type="button" aria-pressed={customerMode === "new"} onClick={() => { setCustomerMode("new"); setSiteId(""); }}>＋ New customer</button>
        </div>
        {customerMode === "existing" && (customers == null ? <div className="loading-line" /> : customers.length
          ? <select id="t-customer" aria-label="Customer" value={customerId} onChange={(event) => setCustomerId(event.target.value)}><option value="">Choose a customer…</option>{customers.map((customer) => <option key={customer.id} value={customer.id}>{customer.name}</option>)}</select>
          : <small>No customers yet. Tap <b>＋ New customer</b>.</small>)}
      </div>
      {customerMode === "new" && <>
        <div className="form-field full"><label htmlFor="nc-name">Customer name *</label><input id="nc-name" value={newCustomer.name} maxLength={120} placeholder="Business or homeowner name" onChange={(event) => setNewCustomer({ ...newCustomer, name: event.target.value })} /></div>
        <div className="form-field"><label htmlFor="nc-contact">Contact</label><input id="nc-contact" value={newCustomer.contactName} maxLength={120} onChange={(event) => setNewCustomer({ ...newCustomer, contactName: event.target.value })} /></div>
        <div className="form-field"><label htmlFor="nc-phone">Phone</label><input id="nc-phone" type="tel" value={newCustomer.phone} maxLength={40} onChange={(event) => setNewCustomer({ ...newCustomer, phone: event.target.value })} /></div>
        <div className="form-field"><label htmlFor="nc-email">Email</label><input id="nc-email" type="email" value={newCustomer.email} maxLength={120} onChange={(event) => setNewCustomer({ ...newCustomer, email: event.target.value })} /></div>
        <div className="form-field"><label htmlFor="nc-billing">Billing address</label><input id="nc-billing" value={newCustomer.address} maxLength={240} onChange={(event) => setNewCustomer({ ...newCustomer, address: event.target.value })} /></div>
      </>}
      {customerMode === "existing" && !!sites.length && <div className="form-field full"><label htmlFor="t-site">Site</label><select id="t-site" value={siteId} onChange={(event) => setSiteId(event.target.value)}>{sites.map((site) => <option key={site.id} value={site.id}>{siteLabel(site)}{site.name && site.address ? ` · ${site.address}` : ""}</option>)}<option value="">＋ New site / no specific site</option></select></div>}
      {(customerMode === "new" || (customerId && !siteId)) && <>
        <div className="form-field"><label htmlFor="ns-name">Site name</label><input id="ns-name" value={newSite.name} maxLength={120} placeholder="e.g. Main office" onChange={(event) => setNewSite({ ...newSite, name: event.target.value })} /></div>
        <div className="form-field"><label htmlFor="ns-address">Service address</label><input id="ns-address" value={newSite.address} maxLength={220} placeholder="Where the equipment is" onChange={(event) => setNewSite({ ...newSite, address: event.target.value })} /></div>
      </>}
      <div className="form-field full"><label htmlFor="t-title">Problem *</label><input id="t-title" value={form.title} maxLength={120} required placeholder="Front gate reader not reading cards" onChange={(event) => set("title", event.target.value)} /></div>
      <div className="form-field full"><label htmlFor="t-problem">Details</label><textarea id="t-problem" rows={3} maxLength={5000} value={form.problem} placeholder="What the customer reported, when it started, who to ask for…" onChange={(event) => set("problem", event.target.value)} /></div>
      <div className="form-field"><label htmlFor="t-device">Device ID</label><input id="t-device" value={form.deviceLabel} maxLength={80} placeholder="e.g. CAM-12 or RDR-3" onChange={(event) => set("deviceLabel", event.target.value)} /></div>
      <div className="form-field"><label htmlFor="t-priority">Priority</label><select id="t-priority" value={form.priority} onChange={(event) => set("priority", event.target.value)}>{TICKET_PRIORITIES.map((priority) => <option key={priority} value={priority}>{TICKET_PRIORITY_LABELS[priority]}</option>)}</select></div>
      {workspace?.canManage && <>
        <div className="form-field"><label htmlFor="t-billing">Billing</label><select id="t-billing" value={form.billing} onChange={(event) => set("billing", event.target.value)}>{TICKET_BILLING.map((billing) => <option key={billing} value={billing}>{TICKET_BILLING_LABELS[billing]}</option>)}</select></div>
        <div className="form-field"><label htmlFor="t-date">Visit date</label><input id="t-date" type="date" value={form.scheduledDate} onChange={(event) => set("scheduledDate", event.target.value)} /></div>
        {!!crew.length && <div className="form-field full"><label>Assign</label><div className="install-crew">{crew.map((member) => <label key={member.email} className="install-tech"><input type="checkbox" checked={form.techEmails.includes(member.email.toLowerCase())} onChange={(event) => set("techEmails", event.target.checked ? [...form.techEmails, member.email.toLowerCase()] : form.techEmails.filter((email) => email !== member.email.toLowerCase()))} />{member.displayName}</label>)}</div></div>}
      </>}
    </div>
    {error && <div className="error-banner" style={{ margin: "0 24px" }} role="alert">{error}</div>}
    <div className="modal-actions"><button type="button" className="action-button secondary" onClick={onClose}>Cancel</button><button className="action-button" disabled={saving || (customerMode === "existing" ? !customerId : !newCustomer.name.trim()) || !form.title.trim()}>{saving ? "Creating…" : "Create ticket"}</button></div>
  </form></div>;
}
