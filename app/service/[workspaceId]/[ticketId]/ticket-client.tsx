"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { siteLabel } from "@/app/lib/customer-sites";
import { JobTime } from "@/app/components/job-time";
import { SignaturePad } from "@/app/components/signature-pad";
import {
  TICKET_BILLING, TICKET_BILLING_LABELS, TICKET_PRIORITIES, TICKET_PRIORITY_LABELS, TICKET_STATUSES, TICKET_STATUS_LABELS, signBlocker,
  type ServiceTicket, type TicketPart, type TicketStatus, type TimeEntry,
} from "@/app/lib/service-tickets";

type Site = { id: string; name: string; address: string; contactName: string; phone: string; notes: string; archived: boolean };
type Crew = { email: string; displayName: string; role: string };
type Letterhead = { companyName: string; address: string; phone: string; email: string; website: string; license: string; accentColor: string; logoUrl: string | null };
type Payload = {
  trackedTime: { id: string; date: string; tech: string; hours: number }[];
  canUpdate: boolean; canManage: boolean; priced: boolean; canSign: boolean; ticket: ServiceTicket;
  totals: { parts: number; hours: number; labor: number; trip: number; total: number; billed: number; unpriced: number } | null;
  customer: { id: string; name: string; contactName: string; phone: string; email: string; address: string } | null;
  site: Site | null; sites: Site[]; signature: { signerName: string; signedAt: number; capturedBy: string; imageUrl: string } | null; crew: Crew[]; letterhead: Letterhead;
};
type Draft = Pick<ServiceTicket, "title" | "problem" | "deviceLabel" | "status" | "priority" | "billing" | "resolution" | "returnReason"> & {
  scheduledDate: string; returnDate: string; techEmails: string[]; siteId: string; parts: TicketPart[]; time: TimeEntry[]; tripCharge: string;
};

const money = (value: number | null) => value == null ? "—" : value.toLocaleString("en-US", { style: "currency", currency: "USD" });
const longDate = (value: string) => new Date(`${value}T12:00:00`).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric", year: "numeric" });
const stamp = (value: number) => new Date(value).toLocaleString([], { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
const todayIso = () => { const now = new Date(); return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`; };
const localId = () => `n${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

function toDraft(ticket: ServiceTicket): Draft {
  return {
    title: ticket.title, problem: ticket.problem, deviceLabel: ticket.deviceLabel, status: ticket.status, priority: ticket.priority, billing: ticket.billing,
    resolution: ticket.resolution, returnReason: ticket.returnReason, scheduledDate: ticket.scheduledDate || "", returnDate: ticket.returnDate || "",
    techEmails: ticket.techEmails, siteId: ticket.siteId || "", parts: ticket.parts, time: ticket.time, tripCharge: ticket.tripCharge == null ? "" : String(ticket.tripCharge),
  };
}

/** Only the fields that changed, limited to what this role may send. */
function changesFrom(ticket: ServiceTicket, draft: Draft, office: boolean) {
  const base = toDraft(ticket);
  const changes: Record<string, unknown> = {};
  const techFields = ["problem", "deviceLabel", "status", "resolution", "returnReason"] as const;
  for (const key of techFields) if (draft[key] !== base[key]) changes[key] = draft[key];
  if (draft.returnDate !== base.returnDate) changes.returnDate = draft.returnDate || null;
  if (JSON.stringify(draft.parts) !== JSON.stringify(base.parts)) changes.parts = draft.parts;
  if (JSON.stringify(draft.time) !== JSON.stringify(base.time)) changes.time = draft.time;
  if (office) {
    for (const key of ["title", "priority", "billing"] as const) if (draft[key] !== base[key]) changes[key] = draft[key];
    if (draft.scheduledDate !== base.scheduledDate) changes.scheduledDate = draft.scheduledDate || null;
    if (draft.siteId !== base.siteId) changes.siteId = draft.siteId || null;
    if (draft.techEmails.join() !== base.techEmails.join()) changes.techEmails = draft.techEmails;
    if (draft.tripCharge !== base.tripCharge) changes.tripCharge = draft.tripCharge === "" ? null : Number(draft.tripCharge);
  }
  return changes;
}

function Card({ title, children, aside }: { title: string; children: ReactNode; aside?: ReactNode }) {
  return <section className="panel ticket-card"><div className="ticket-card-head"><h2>{title}</h2>{aside}</div>{children}</section>;
}

export function TicketClient({ workspaceId, ticketId, userName }: { workspaceId: string; ticketId: string; userName: string }) {
  const [data, setData] = useState<Payload | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [emailOpen, setEmailOpen] = useState(false);
  const url = `/api/workspaces/${workspaceId}/tickets/${ticketId}`;

  const load = useCallback(async () => {
    try {
      const response = await fetch(url, { cache: "no-store" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "The ticket could not be loaded.");
      setData(payload); setDraft(toDraft(payload.ticket)); setError("");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The ticket could not be loaded."); }
  }, [url]);
  useEffect(() => { const task = window.setTimeout(() => void load(), 0); return () => window.clearTimeout(task); }, [load]);

  const changes = data && draft ? changesFrom(data.ticket, draft, data.canManage) : {};
  const dirty = Object.keys(changes).length > 0;
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  if (!data || !draft) return <div className="app-main"><Link className="detail-back" href="/service">← Service</Link>{error ? <div className="error-banner">{error}</div> : <div className="loading-line" />}</div>;

  const { ticket, canUpdate, canManage, priced } = data;
  const locked = Boolean(ticket.signedAt);
  const editable = canUpdate && !locked;
  const crewName = (email: string) => data.crew.find((member) => member.email.toLowerCase() === email.toLowerCase())?.displayName || email;
  const update = <K extends keyof Draft>(key: K, value: Draft[K]) => { setDraft((current) => current ? { ...current, [key]: value } : current); setMessage(""); };

  async function save(extra?: Record<string, unknown>, done = "Ticket saved.") {
    if (!data || !draft) return false;
    setSaving(true); setError(""); setMessage("");
    try {
      const response = await fetch(url, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(extra ?? { changes: changesFrom(data.ticket, draft, data.canManage) }) });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || "The ticket could not be saved.");
      await load(); setMessage(done); return true;
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The ticket could not be saved."); return false; }
    finally { setSaving(false); }
  }

  async function setStatus(status: TicketStatus) {
    if (!draft) return;
    if (status === "RETURN_TRIP" && !draft.returnReason.trim()) { update("status", "RETURN_TRIP"); setMessage("Say why a return trip is needed, then Save."); return; }
    const next = { ...draft, status };
    setDraft(next);
    if (!data) return;
    const body = { changes: changesFrom(data.ticket, next, data.canManage) };
    await save(body, status === "COMPLETED" ? (next.resolution.trim() ? "Marked completed. The customer can sign below." : "Marked completed. Fill in what was done so the customer can sign.") : `Marked ${TICKET_STATUS_LABELS[status].toLowerCase()}.`);
  }

  const totals = data.totals;
  const site = data.sites.find((item) => item.id === (draft.siteId || ticket.siteId)) || data.site;
  const blocker = signBlocker(ticket);
  const lh = data.letterhead;

  return <div className="app-main ticket-page">
    <div className="no-print">
      <Link className="detail-back" href="/service">← Service</Link>
      <div className="job-tags">
        <span className="job-number">{ticket.number}</span>
        <span className="ticket-chip" data-status={ticket.status}>{TICKET_STATUS_LABELS[ticket.status]}</span>
        {ticket.priority !== "NORMAL" && <span className="priority-chip" data-priority={ticket.priority}>{TICKET_PRIORITY_LABELS[ticket.priority]}</span>}
        {ticket.billing !== "BILLABLE" && <span className="proposal-chip">{TICKET_BILLING_LABELS[ticket.billing]}</span>}
        {locked && <span className="proposal-chip" data-status="APPROVED">Signed</span>}
      </div>
      <h1 className="page-title">{ticket.title}</h1>
      <p className="page-subtitle">{data.customer ? <Link className="job-customer" href="/customers">{data.customer.name}</Link> : "Customer"}{site ? ` · ${siteLabel(site)}` : ""}{ticket.deviceLabel ? ` · ${ticket.deviceLabel}` : ""}</p>
      <div className="detail-meta"><span>{ticket.scheduledDate ? `Visit ${longDate(ticket.scheduledDate)}` : "No visit date"}</span><span>{ticket.techEmails.length ? ticket.techEmails.map(crewName).join(", ") : "Unassigned"}</span>{ticket.returnTrips > 0 && <span>{ticket.returnTrips} return {ticket.returnTrips === 1 ? "trip" : "trips"}</span>}</div>

      {editable && <div className="job-actions">
        {ticket.status !== "IN_PROGRESS" && ticket.status !== "COMPLETED" && <button type="button" className="action-button" disabled={saving} onClick={() => void setStatus("IN_PROGRESS")}>Start work</button>}
        {ticket.status !== "COMPLETED" && <button type="button" className={`action-button${ticket.status === "IN_PROGRESS" ? "" : " secondary"}`} disabled={saving} onClick={() => void setStatus("COMPLETED")}>Mark completed</button>}
        {ticket.status !== "RETURN_TRIP" && ticket.status !== "COMPLETED" && <button type="button" className="action-button secondary" disabled={saving} onClick={() => void setStatus("RETURN_TRIP")}>Return trip needed</button>}
        {ticket.status === "COMPLETED" && <button type="button" className="action-button secondary" disabled={saving} onClick={() => void setStatus("IN_PROGRESS")}>Reopen</button>}
        <button type="button" className="action-button secondary" onClick={() => window.print()}>Print / PDF</button>
        <button type="button" className="action-button secondary" onClick={() => setEmailOpen((open) => !open)}>Email report</button>
      </div>}
      {!editable && <div className="job-actions"><button type="button" className="action-button secondary" onClick={() => window.print()}>Print / PDF</button>{canUpdate && <button type="button" className="action-button secondary" onClick={() => setEmailOpen((open) => !open)}>Email report</button>}</div>}
      {canUpdate && <EmailReport url={`${url}/email`} open={emailOpen} onClose={() => setEmailOpen(false)} defaultTo={data.customer?.email || ""} dirty={dirty} onSent={(text) => setMessage(text)} />}

      {locked && <div className="notice-banner">Signed by {data.signature?.signerName || "the customer"} on {stamp(ticket.signedAt!)}. This ticket is a record and can no longer be changed.</div>}
      {error && <div className="error-banner" role="alert">{error}</div>}
      {message && <p role="status" className="ticket-message">{message}</p>}

      {draft.status === "RETURN_TRIP" && <section className="panel ticket-card ticket-return">
        <div className="ticket-card-head"><h2>Return trip needed</h2></div>
        <div className="ticket-fields">
          <label className="form-field full"><span>Why</span><textarea rows={2} maxLength={2000} disabled={!editable} value={draft.returnReason} placeholder="Part on order, need lift, customer not available…" onChange={(event) => update("returnReason", event.target.value)} /></label>
          <label className="form-field"><span>Return date</span><input type="date" disabled={!editable} value={draft.returnDate} onChange={(event) => update("returnDate", event.target.value)} /></label>
          {editable && ticket.status === "RETURN_TRIP" && <div className="form-field"><span>&nbsp;</span><button type="button" className="action-button secondary" disabled={saving || dirty || !ticket.returnDate} title={dirty ? "Save first" : !ticket.returnDate ? "Set and save a return date first" : ""} onClick={() => void save({ action: "scheduleReturn" }, "Return visit scheduled.")}>Schedule return visit</button></div>}
        </div>
      </section>}

      <div className="ticket-grid">
        <div className="ticket-stack">
          <Card title="Call details">
            <fieldset className="ticket-fields" disabled={!editable}>
              {canManage && <label className="form-field full"><span>Problem</span><input value={draft.title} maxLength={120} onChange={(event) => update("title", event.target.value)} /></label>}
              <label className="form-field full"><span>Details</span><textarea rows={3} maxLength={5000} value={draft.problem} onChange={(event) => update("problem", event.target.value)} /></label>
              <label className="form-field"><span>Device ID</span><input value={draft.deviceLabel} maxLength={80} placeholder="e.g. CAM-12" onChange={(event) => update("deviceLabel", event.target.value)} /></label>
              <label className="form-field"><span>Status</span><select value={draft.status} onChange={(event) => update("status", event.target.value as TicketStatus)}>{TICKET_STATUSES.map((status) => <option key={status} value={status}>{TICKET_STATUS_LABELS[status]}</option>)}</select></label>
              {canManage && <>
                <label className="form-field"><span>Priority</span><select value={draft.priority} onChange={(event) => update("priority", event.target.value as Draft["priority"])}>{TICKET_PRIORITIES.map((priority) => <option key={priority} value={priority}>{TICKET_PRIORITY_LABELS[priority]}</option>)}</select></label>
                <label className="form-field"><span>Billing</span><select value={draft.billing} onChange={(event) => update("billing", event.target.value as Draft["billing"])}>{TICKET_BILLING.map((billing) => <option key={billing} value={billing}>{TICKET_BILLING_LABELS[billing]}</option>)}</select></label>
                <label className="form-field"><span>Visit date</span><input type="date" value={draft.scheduledDate} onChange={(event) => update("scheduledDate", event.target.value)} /></label>
                <label className="form-field"><span>Site</span><select value={draft.siteId} onChange={(event) => update("siteId", event.target.value)}><option value="">No specific site</option>{data.sites.map((item) => <option key={item.id} value={item.id}>{siteLabel(item)}</option>)}</select></label>
                <div className="form-field full"><span>Assigned</span><div className="install-crew">{data.crew.map((member) => <label key={member.email} className="install-tech"><input type="checkbox" checked={draft.techEmails.includes(member.email.toLowerCase())} onChange={(event) => update("techEmails", event.target.checked ? [...draft.techEmails, member.email.toLowerCase()] : draft.techEmails.filter((email) => email !== member.email.toLowerCase()))} />{member.displayName}</label>)}</div></div>
              </>}
            </fieldset>
            {site && (site.contactName || site.phone || site.notes) && <div className="ticket-site-note"><b>Site</b>{[site.contactName, site.phone].filter(Boolean).join(" · ")}{site.notes && <p>{site.notes}</p>}</div>}
          </Card>

          <Card title="Work performed" aside={ticket.status === "COMPLETED" && !draft.resolution.trim() ? <small className="ticket-warn">Needed for sign-off</small> : undefined}>
            <fieldset className="ticket-fields" disabled={!editable}>
              <label className="form-field full"><span>What was done</span><textarea rows={5} maxLength={10_000} value={draft.resolution} placeholder="Diagnosis, repair, parts replaced, follow-up…" onChange={(event) => update("resolution", event.target.value)} /></label>
            </fieldset>
            <h3 className="ticket-sub">Parts</h3>
            {draft.parts.length ? <div className="ticket-lines">{draft.parts.map((part, index) => <div key={part.id} className={`ticket-line${priced ? " priced" : ""}`}>
              <input aria-label="Part" value={part.name} disabled={!editable} maxLength={160} onChange={(event) => update("parts", draft.parts.map((item, position) => position === index ? { ...item, name: event.target.value } : item))} />
              <input aria-label="Quantity" type="number" min={0.01} step="any" inputMode="decimal" value={part.qty} disabled={!editable} onChange={(event) => update("parts", draft.parts.map((item, position) => position === index ? { ...item, qty: Number(event.target.value) || 0 } : item))} />
              {priced && <input aria-label="Unit price" type="number" min={0} step="0.01" inputMode="decimal" placeholder="Price" value={part.unitPrice ?? ""} disabled={!editable || !canManage} onChange={(event) => update("parts", draft.parts.map((item, position) => position === index ? { ...item, unitPrice: event.target.value === "" ? null : Number(event.target.value) } : item))} />}
              {editable && <button type="button" className="print-duplicate" onClick={() => update("parts", draft.parts.filter((_, position) => position !== index))}>Remove</button>}
            </div>)}</div> : <p className="ticket-empty">No parts used.</p>}
            {editable && <button type="button" className="print-duplicate" onClick={() => update("parts", [...draft.parts, { id: localId(), name: "", qty: 1, unitPrice: null }])}>＋ Add part</button>}
            {!!draft.time.length && <h3 className="ticket-sub">Typed hours</h3>}
            {draft.time.length ? <div className="ticket-lines">{draft.time.map((entry, index) => <div key={entry.id} className="ticket-line time">
              <input aria-label="Date" type="date" value={entry.date} disabled={!editable} onChange={(event) => update("time", draft.time.map((item, position) => position === index ? { ...item, date: event.target.value } : item))} />
              <input aria-label="Technician" value={entry.tech} disabled={!editable} maxLength={120} onChange={(event) => update("time", draft.time.map((item, position) => position === index ? { ...item, tech: event.target.value } : item))} />
              <input aria-label="Hours" type="number" min={0.25} max={24} step={0.25} inputMode="decimal" value={entry.hours} disabled={!editable} onChange={(event) => update("time", draft.time.map((item, position) => position === index ? { ...item, hours: Number(event.target.value) || 0 } : item))} />
              {editable && <button type="button" className="print-duplicate" onClick={() => update("time", draft.time.filter((_, position) => position !== index))}>Remove</button>}
            </div>)}</div> : null}
          </Card>
          <JobTime ticketId={ticketId} canLog={canUpdate && !locked} title="Hours on this call" />
        </div>

        {priced && totals && <Card title="Charges" aside={<small>{ticket.billing === "BILLABLE" ? "Billed to the customer" : `${TICKET_BILLING_LABELS[ticket.billing]}: no charge`}</small>}>
          <div className="sum ticket-sum">
            <div><span>Parts{totals.unpriced ? ` (${totals.unpriced} unpriced)` : ""}</span><span>{money(totals.parts)}</span></div>
            <div><span>Labor ({totals.hours} hr{ticket.laborRate != null ? ` × ${money(ticket.laborRate)}` : ", no rate set"})</span><span>{money(totals.labor)}</span></div>
            <div><span>Trip charge</span>{canManage && editable ? <input aria-label="Trip charge" type="number" min={0} step="1" inputMode="decimal" value={draft.tripCharge} placeholder="0" onChange={(event) => update("tripCharge", event.target.value)} /> : <span>{money(totals.trip)}</span>}</div>
            <div className="big"><span>{ticket.billing === "BILLABLE" ? "Total" : "Billed"}</span><span>{money(totals.billed)}</span></div>
          </div>
          <p className="ticket-empty">Totals update after you save.</p>
        </Card>}
      </div>

      {editable && <div className="ticket-savebar"><span>{dirty ? "Unsaved changes" : "All changes saved"}</span><button type="button" className="action-button" disabled={!dirty || saving} onClick={() => void save()}>{saving ? "Saving…" : "Save changes"}</button></div>}
    </div>

    <article className="service-report" style={{ ["--accent" as string]: lh.accentColor }}>
      <header className="report-letterhead">
        <div>{lh.logoUrl ? <img src={lh.logoUrl} alt={lh.companyName} className="report-logo" /> : <strong className="report-company">{lh.companyName}</strong>}</div>
        <div className="report-company-block"><strong>{lh.companyName}</strong>{lh.address && <span className="preline">{lh.address}</span>}<span>{[lh.phone, lh.email, lh.website].filter(Boolean).join(" · ")}</span>{lh.license && <small>{lh.license}</small>}</div>
      </header>
      <div className="report-title"><p>Service report</p><h2>{ticket.title}</h2><dl><div><dt>Ticket</dt><dd>{ticket.number}</dd></div><div><dt>Status</dt><dd>{TICKET_STATUS_LABELS[ticket.status]}</dd></div><div><dt>Visit</dt><dd>{ticket.scheduledDate ? longDate(ticket.scheduledDate) : "—"}</dd></div></dl></div>
      <div className="report-parties">
        <div><span>Customer</span><strong>{data.customer?.name}</strong>{data.customer?.contactName && <em>{data.customer.contactName}</em>}{data.customer?.phone && <em>{data.customer.phone}</em>}</div>
        <div><span>Site</span><strong>{site ? siteLabel(site) : "—"}</strong>{site?.name && site.address && <em>{site.address}</em>}{ticket.deviceLabel && <em>Device {ticket.deviceLabel}</em>}</div>
      </div>
      {ticket.problem && <section><h3>Reported problem</h3><p className="preline">{ticket.problem}</p></section>}
      <section><h3>Work performed</h3><p className="preline">{ticket.resolution || "—"}</p></section>
      {ticket.status === "RETURN_TRIP" && ticket.returnReason && <section><h3>Return trip needed</h3><p className="preline">{ticket.returnReason}{ticket.returnDate ? ` (planned ${longDate(ticket.returnDate)})` : ""}</p></section>}
      {!!ticket.parts.length && <section><h3>Parts</h3><table><thead><tr><th className="n">Qty</th><th>Part</th>{priced && ticket.billing === "BILLABLE" && <><th className="n">Each</th><th className="n">Amount</th></>}</tr></thead><tbody>{ticket.parts.map((part) => <tr key={part.id}><td className="n">{part.qty}</td><td>{part.name}</td>{priced && ticket.billing === "BILLABLE" && <><td className="n">{money(part.unitPrice)}</td><td className="n">{part.unitPrice == null ? "—" : money(part.unitPrice * part.qty)}</td></>}</tr>)}</tbody></table></section>}
      {!!(ticket.time.length + data.trackedTime.length) && <section><h3>Labor</h3><table><thead><tr><th>Date</th><th>Technician</th><th className="n">Hours</th></tr></thead><tbody>{[...ticket.time, ...data.trackedTime].sort((a, b) => a.date.localeCompare(b.date)).map((entry) => <tr key={entry.id}><td>{longDate(entry.date)}</td><td>{entry.tech}</td><td className="n">{entry.hours}</td></tr>)}</tbody></table></section>}
      {priced && totals && (ticket.billing === "BILLABLE"
        ? <div className="report-totals"><div><span>Parts</span><span>{money(totals.parts)}</span></div><div><span>Labor</span><span>{money(totals.labor)}</span></div>{totals.trip > 0 && <div><span>Trip charge</span><span>{money(totals.trip)}</span></div>}<div className="big"><span>Total</span><span>{money(totals.total)}</span></div></div>
        : <p className="report-note"><strong>{TICKET_BILLING_LABELS[ticket.billing]}:</strong> no charge for this visit.</p>)}

      <section className="report-signoff">
        <h3>Customer sign-off</h3>
        {data.signature ? <div className="report-signed"><img src={data.signature.imageUrl} alt={`Signature of ${data.signature.signerName}`} /><p><strong>{data.signature.signerName}</strong> · {stamp(data.signature.signedAt)}</p></div>
          : data.canSign ? <SignaturePad defaultName={data.customer?.contactName || ""} onSign={async (name, image) => {
              const response = await fetch(`${url}/signature`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name, image }) });
              const payload = await response.json().catch(() => ({}));
              if (!response.ok) throw new Error(payload.error || "The signature could not be saved.");
              await load(); setMessage("Signed. The ticket is now locked as a record.");
            }} />
          : <><p className="report-note no-print">{blocker}</p><div className="report-sigline"><div>Customer signature</div><div>Printed name</div><div>Date</div></div></>}
        <p className="report-fineprint">By signing, the customer confirms the work described above was performed{ticket.billing === "BILLABLE" ? " and agrees to the charges shown" : ""}.</p>
      </section>
    </article>
  </div>;
}

type EmailHistory = { id: string; recipients: string[]; createdAt: number }[];

/** Sends the service report to the customer by email, and lists what was already sent. */
function EmailReport({ url, open, onClose, defaultTo, dirty, onSent }: { url: string; open: boolean; onClose: () => void; defaultTo: string; dirty: boolean; onSent: (message: string) => void }) {
  const [info, setInfo] = useState<{ configured: boolean; history: EmailHistory } | null>(null);
  const [to, setTo] = useState(defaultTo);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    fetch(url, { cache: "no-store" }).then((response) => response.ok ? response.json() : null).then((payload) => { if (live && payload) setInfo(payload); }).catch(() => undefined);
    return () => { live = false; };
  }, [url]);
  if (!open && !info?.history.length) return null;
  async function send() {
    setBusy(true); setError("");
    try {
      const response = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ to, message: note, requestId: crypto.randomUUID() }) });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || "The email could not be sent.");
      setInfo((current) => ({ configured: current?.configured ?? true, history: payload.history || [] })); setNote(""); onClose(); onSent(`Service report emailed to ${to}.`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The email could not be sent."); }
    finally { setBusy(false); }
  }
  return <section className="panel ticket-card">
    {open && <>
      <div className="ticket-card-head"><h2>Email the service report</h2></div>
      {info && !info.configured ? <p className="ticket-empty">Email is not set up on this site yet.</p> : <div className="ticket-fields">
        <label className="form-field full"><span>Send to</span><input type="email" multiple value={to} maxLength={500} placeholder="customer@example.com" onChange={(event) => setTo(event.target.value)} /></label>
        <label className="form-field full"><span>Message (optional)</span><textarea rows={2} maxLength={2000} value={note} placeholder="Leave blank for a short standard note." onChange={(event) => setNote(event.target.value)} /></label>
        {dirty && <p className="ticket-warn full">Save your changes first so the email matches what is on screen.</p>}
        <div className="form-field full" style={{ display: "flex", gap: 8, flexDirection: "row" }}>
          <button type="button" className="action-button" disabled={busy || dirty || !to.trim()} onClick={() => void send()}>{busy ? "Sending…" : "Send report"}</button>
          <button type="button" className="action-button secondary" disabled={busy} onClick={onClose}>Cancel</button>
        </div>
      </div>}
      {error && <div className="error-banner" role="alert">{error}</div>}
    </>}
    {!!info?.history.length && <p className="ticket-empty">Emailed: {info.history.slice(0, 4).map((item) => `${item.recipients.join(", ")} (${stamp(item.createdAt)})`).join(" · ")}</p>}
  </section>;
}
