"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { deviceTypes, systems } from "@/app/lib/device-catalog";
import { buildDeviceReport } from "@/app/lib/parts-report";
import { buildEstimate, type PriceBookItem, type PriceBookSettings } from "@/app/lib/price-book";
import {
  PRICING_STYLES, PRICING_STYLE_LABELS, buildProposalPricing, cleanProposal, cleanSettings, defaultProposal, defaultScope,
  type Proposal, type ProposalPricing, type ProposalSettings,
} from "@/app/lib/proposal";
import {
  PROPOSAL_STATUS_LABELS, allowedActions, displayNumber, isLocked,
  type ProposalAction, type ProposalRevisionSummary, type ProposalStatus,
} from "@/app/lib/proposal-lifecycle";
import { ProposalDocument, type ProposalAcceptance } from "./proposal-document";
import styles from "./proposal.module.css";

type ProjectPayload = {
  project: { id: string; organizationId: string | null; name: string; siteName: string; address: string; companyName: string };
  prints: { id: string; name: string; mimeType: string; layoutJson?: string | null }[];
};
type ProposalPayload = {
  organizationId: string;
  canManageSettings: boolean;
  companyLogoUrl: string | null;
  settings: ProposalSettings;
  proposal: (Record<string, unknown> & { updatedAt: number; updatedBy: string }) | null;
  lifecycle: Lifecycle;
  revisions: ProposalRevisionSummary[];
};
type Lifecycle = { status: ProposalStatus; revision: number; sentAt: number | null; decidedAt: number | null; pricing: ProposalPricing | null };
type ArchivedRevision = { revision: number; status: ProposalStatus; sentAt: number | null; decidedAt: number | null; proposal: Record<string, unknown> | null; pricing: ProposalPricing | null };
type EmailInfo = {
  configured: boolean; lastViewedAt: number | null;
  history: { id: string; kind: string; recipients: string[]; subject: string; sentBy: string | null; createdAt: number }[];
  approval: (ProposalAcceptance & { revision: number }) | null;
};
const EMAIL_KINDS: Record<string, string> = { PROPOSAL: "Proposal emailed", PROPOSAL_APPROVED_OFFICE: "Approval notice to office", PROPOSAL_APPROVED_CUSTOMER: "Approval copy to customer" };
const stampTime = (value: number) => new Date(value).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
type PriceBookPayload = { items: PriceBookItem[]; settings: PriceBookSettings };

async function getJson<T>(url: string, fallbackError: string): Promise<T> {
  const response = await fetch(url, { cache: "no-store" });
  const text = await response.text();
  let payload: Record<string, unknown> = {};
  try { payload = text ? JSON.parse(text) : {}; } catch { payload = { error: text.slice(0, 200) }; }
  if (!response.ok) throw new Error(typeof payload.error === "string" ? payload.error : fallbackError);
  return payload as T;
}

async function sendJson(url: string, method: "PUT" | "POST", body: unknown, fallbackError: string) {
  const response = await fetch(url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const text = await response.text();
  let payload: Record<string, unknown> = {};
  try { payload = text ? JSON.parse(text) : {}; } catch { payload = { error: text.slice(0, 200) }; }
  if (!response.ok) throw new Error(typeof payload.error === "string" ? payload.error : fallbackError);
  return payload;
}

function Field({ label, full, children, hint }: { label: string; full?: boolean; children: ReactNode; hint?: string }) {
  return <label className={`${styles.field} ${full ? styles.full : ""}`}>{label}{children}{hint && <span className={styles.hint}>{hint}</span>}</label>;
}

const numberOrNull = (value: string) => {
  if (value.trim() === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? Math.min(100, Math.max(0, number)) : null;
};
const finiteOrZero = (value: string) => { const number = Number(value); return Number.isFinite(number) ? number : 0; };
const shortDate = (value: number | null) => value ? new Date(value).toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" }) : "";
const money = (value: number | null) => value == null ? "—" : value.toLocaleString("en-US", { style: "currency", currency: "USD" });

const ACTION_BUTTONS: Record<ProposalAction, { label: string; confirm?: string; secondary?: boolean }> = {
  send: { label: "Mark as sent", confirm: "Mark this proposal as sent to the customer? Its prices are frozen and it is locked. Later changes need a revision." },
  approve: { label: "Customer approved", confirm: "Mark this proposal as approved by the customer? This also creates the install job." },
  decline: { label: "Customer declined", secondary: true },
  undo: { label: "Back to waiting on customer", secondary: true },
  revise: { label: "Create revision", confirm: "Start a new revision? This one is kept in the history exactly as it was sent, and the new revision opens as an editable draft.", secondary: true },
};
const ACTION_DONE: Record<ProposalAction, string> = {
  send: "Proposal marked as sent. It is now locked.", approve: "Proposal marked as approved.", decline: "Proposal marked as declined.",
  undo: "Proposal is back to waiting on the customer.", revise: "",
};
const STATUS_HELP: Record<ProposalStatus, string> = {
  EXPIRED: "No answer within 30 days, so this job was archived. Reopen it if the customer comes back, or create a revision to re-bid.",
  DRAFT: "Editable. Mark it as sent when it goes to the customer.",
  SENT: "Locked and waiting on the customer. To change it, create a revision.",
  APPROVED: "The customer approved this proposal.",
  DECLINED: "The customer declined. Create a revision to re-bid.",
};

export function ProposalClient({ projectId }: { projectId: string }) {
  const [project, setProject] = useState<ProjectPayload | null>(null);
  const [meta, setMeta] = useState<Omit<ProposalPayload, "settings" | "proposal"> | null>(null);
  const [priceBook, setPriceBook] = useState<PriceBookPayload | null>(null);
  const [settings, setSettings] = useState<ProposalSettings | null>(null);
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [dirty, setDirty] = useState(false);
  const [settingsDirty, setSettingsDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [lifecycle, setLifecycle] = useState<Lifecycle | null>(null);
  const [revisions, setRevisions] = useState<ProposalRevisionSummary[]>([]);
  const [archived, setArchived] = useState<ArchivedRevision | null>(null);
  const [acting, setActing] = useState(false);
  const [emailInfo, setEmailInfo] = useState<EmailInfo | null>(null);
  const [emailOpen, setEmailOpen] = useState(false);
  const [emailTo, setEmailTo] = useState("");
  const [emailNote, setEmailNote] = useState("");
  const [emailing, setEmailing] = useState(false);
  const [sentLink, setSentLink] = useState("");

  const rows = useMemo(() => buildDeviceReport(project?.prints || [], "parts", deviceTypes, systems), [project?.prints]);
  const estimate = useMemo(() => priceBook ? buildEstimate(rows, priceBook.items, priceBook.settings) : null, [rows, priceBook]);
  const pricing = useMemo(() => estimate && proposal ? buildProposalPricing(estimate, proposal, priceBook?.settings.laborRate ?? null) : null, [estimate, proposal, priceBook]);

  const load = useCallback(async () => {
    setError("");
    try {
      const [projectData, proposalData] = await Promise.all([
        getJson<ProjectPayload>(`/api/projects/${projectId}`, "The project could not be loaded."),
        getJson<ProposalPayload>(`/api/projects/${projectId}/proposal`, "The proposal could not be loaded."),
      ]);
      const [priceBookData, emailData] = await Promise.all([
        getJson<PriceBookPayload>(`/api/workspaces/${proposalData.organizationId}/price-book`, "The price book could not be loaded."),
        getJson<EmailInfo>(`/api/projects/${projectId}/proposal/email`, "").catch(() => null),
      ]);
      setEmailInfo(emailData);
      const projectRows = buildDeviceReport(projectData.prints, "parts", deviceTypes, systems);
      const projectEstimate = buildEstimate(projectRows, priceBookData.items, priceBookData.settings);
      const base = defaultProposal(projectData.project, proposalData.settings, projectEstimate);
      const stored = proposalData.proposal;
      setProject(projectData);
      setPriceBook(priceBookData);
      setSettings(proposalData.settings);
      setMeta({ organizationId: proposalData.organizationId, canManageSettings: proposalData.canManageSettings, companyLogoUrl: proposalData.companyLogoUrl });
      // A new proposal gets its number from the server on the first save.
      setProposal(stored ? { ...cleanProposal(stored, base), updatedAt: stored.updatedAt, updatedBy: stored.updatedBy } : { ...base, number: "" });
      setLifecycle(proposalData.lifecycle); setRevisions(proposalData.revisions || []); setArchived(null);
      setDirty(false); setSettingsDirty(false);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The proposal could not be loaded."); }
  }, [projectId]);

  useEffect(() => { const task = window.setTimeout(() => void load(), 0); return () => window.clearTimeout(task); }, [load]);

  /** Re-reads the prints and price book without touching unsaved proposal edits. */
  const [refreshing, setRefreshing] = useState(false);
  async function refreshPrices() {
    if (!meta || refreshing) return;
    setRefreshing(true); setError("");
    try {
      const [projectData, priceBookData] = await Promise.all([
        getJson<ProjectPayload>(`/api/projects/${projectId}`, "The project could not be loaded."),
        getJson<PriceBookPayload>(`/api/workspaces/${meta.organizationId}/price-book`, "The price book could not be loaded."),
      ]);
      setProject(projectData); setPriceBook(priceBookData); setMessage("Prices and quantities refreshed from the takeoff and price book.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Prices could not be refreshed."); }
    finally { setRefreshing(false); }
  }

  useEffect(() => {
    if (!dirty && !settingsDirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, settingsDirty]);

  const update = <K extends keyof Proposal>(key: K, value: Proposal[K]) => { setProposal(current => current ? { ...current, [key]: value } : current); setDirty(true); setMessage(""); };
  const updateSettings = <K extends keyof ProposalSettings>(key: K, value: ProposalSettings[K]) => { setSettings(current => current ? { ...current, [key]: value } : current); setSettingsDirty(true); setMessage(""); };

  async function save() {
    if (!proposal || saving) return false;
    setSaving(true); setError("");
    try {
      const payload = await sendJson(`/api/projects/${projectId}/proposal`, "PUT", { proposal }, "The proposal could not be saved.");
      const saved = payload.proposal as Proposal;
      setProposal(saved); setDirty(false); setMessage(`Proposal ${saved.number} saved ${new Date(saved.updatedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}.`);
      return true;
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The proposal could not be saved."); return false; }
    finally { setSaving(false); }
  }

  async function runAction(action: ProposalAction) {
    if (!proposal || !lifecycle || !pricing || acting) return;
    const button = action === "undo" && lifecycle.status === "EXPIRED" ? { ...ACTION_BUTTONS.undo, confirm: undefined } : ACTION_BUTTONS[action];
    if (button.confirm && !window.confirm(button.confirm)) return;
    if (action === "send" && pricing.unpriced > 0 && !window.confirm(`${pricing.unpriced} ${pricing.unpriced === 1 ? "line has" : "lines have"} no price and will show “—” to the customer. Send anyway?`)) return;
    setActing(true); setError(""); setMessage("");
    try {
      // Unsaved edits (or a proposal never saved) are saved first so the frozen copy matches what is on screen.
      if (action === "send" && (dirty || !proposal.updatedAt) && !await save()) return;
      const result = await sendJson(`/api/projects/${projectId}/proposal/status`, "POST", { action, pricing: action === "send" ? pricing : undefined }, "The proposal status could not be changed.");
      await load();
      setMessage(action === "revise" ? `Revision ${lifecycle.revision + 1} started. The earlier version is in the history below.`
        : action === "approve" && typeof result.installNumber === "string" ? `Proposal approved. Install job ${result.installNumber} is ready on the project's Install tab.` : ACTION_DONE[action]);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The proposal status could not be changed."); }
    finally { setActing(false); }
  }

  function openEmail() {
    if (!proposal) return;
    setEmailTo(current => current || proposal.clientEmail); setEmailOpen(true); setSentLink(""); setError(""); setMessage("");
  }

  /** Emails the customer a private link to read and approve. A draft is marked as sent (prices frozen) first. */
  async function emailProposal() {
    if (!proposal || !lifecycle || !pricing || emailing) return;
    if (lifecycle.status === "DRAFT") {
      if (!window.confirm("Emailing marks this proposal as sent: its prices are frozen and it is locked. Later changes need a revision. Continue?")) return;
      if (pricing.unpriced > 0 && !window.confirm(`${pricing.unpriced} ${pricing.unpriced === 1 ? "line has" : "lines have"} no price and will show “—” to the customer. Send anyway?`)) return;
    }
    setEmailing(true); setError(""); setMessage("");
    try {
      if (lifecycle.status === "DRAFT") {
        if ((dirty || !proposal.updatedAt) && !await save()) return;
        await sendJson(`/api/projects/${projectId}/proposal/status`, "POST", { action: "send", pricing }, "The proposal could not be marked as sent.");
      }
      const result = await sendJson(`/api/projects/${projectId}/proposal/email`, "POST", { to: emailTo, message: emailNote, requestId: crypto.randomUUID() }, "The email could not be sent.");
      await load();
      setEmailOpen(false); setEmailNote(""); setSentLink(typeof result.url === "string" ? result.url : "");
      setMessage(`Proposal emailed to ${emailTo}. The customer can approve it online.`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The email could not be sent."); await load(); }
    finally { setEmailing(false); }
  }

  async function viewRevision(revision: number) {
    setError("");
    try {
      const data = await getJson<ArchivedRevision>(`/api/projects/${projectId}/proposal/revisions/${revision}`, "That revision could not be loaded.");
      setArchived(data);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "That revision could not be loaded."); }
  }

  async function saveSettings() {
    if (!settings || !meta || savingSettings) return;
    setSavingSettings(true); setError("");
    try {
      const payload = await sendJson(`/api/workspaces/${meta.organizationId}/proposal-settings`, "PUT", { settings }, "Company proposal settings could not be saved.");
      setSettings(cleanSettings(payload.settings)); setSettingsDirty(false); setMessage("Company proposal settings saved. They apply to every proposal.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Company proposal settings could not be saved."); }
    finally { setSavingSettings(false); }
  }

  function printProposal() {
    if (!proposal || !shown) return;
    const previous = document.title;
    // The browser uses the page title as the suggested PDF file name.
    document.title = `Proposal ${shownNumber} - ${shown.proposal.title}`.replace(/[\\/:*?"<>|]+/g, "-");
    window.addEventListener("afterprint", () => { document.title = previous; }, { once: true });
    window.print();
  }

  function applyCompanyDefaults() {
    if (!settings || !proposal) return;
    if (!window.confirm("Replace this proposal's exclusions, terms, deposit, tax, and signer with your company defaults?")) return;
    setProposal({ ...proposal, exclusions: settings.exclusions, terms: settings.terms, depositPercent: settings.depositPercent, taxPercent: settings.taxPercent, validDays: settings.validDays, signerName: settings.signerName, signerTitle: settings.signerTitle });
    setDirty(true);
  }

  const locked = lifecycle ? isLocked(lifecycle.status) : false;
  // What the preview shows: an archived revision being viewed, the frozen copy of a sent proposal, or the live draft.
  const shown = !proposal || !pricing || !lifecycle ? null
    : archived?.proposal ? { proposal: { ...proposal, ...cleanProposal(archived.proposal, proposal) }, pricing: archived.pricing || pricing, revision: archived.revision }
      : { proposal, pricing: locked && lifecycle.pricing ? lifecycle.pricing : pricing, revision: lifecycle.revision };
  const shownNumber = shown?.proposal.number ? displayNumber(shown.proposal.number, shown.revision) : "Draft";

  if (!project || !proposal || !settings || !pricing || !meta || !priceBook || !lifecycle || !shown) {
    return <div className="app-main"><Link className="detail-back" href={`/projects/${projectId}`}>← Back to project</Link>{error ? <div className="error-banner">{error}</div> : <div className="loading-line" />}</div>;
  }

  const adjustments = proposal.adjustments;
  const setAdjustment = (index: number, change: Partial<{ label: string; amount: number }>) => update("adjustments", adjustments.map((item, position) => position === index ? { ...item, ...change } : item));

  return <div className="app-main">
    <div className={styles.noPrint}>
      <Link className="detail-back" href={`/projects/${projectId}?tab=reports`}>← Back to project</Link>
      <div className={styles.toolbar}>
        <div><h1>Proposal</h1><p>{project.project.name}{project.project.siteName ? ` · ${project.project.siteName}` : ""}</p></div>
        <div className={styles.toolbarActions}>
          {!locked && <span className={styles.saveState} data-dirty={dirty}>{dirty ? "Unsaved changes" : proposal.updatedAt ? `Saved ${new Date(proposal.updatedAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}` : "Not saved yet"}</span>}
          {!locked && <button type="button" className="action-button secondary" onClick={() => void refreshPrices()} disabled={saving || refreshing}>{refreshing ? "Refreshing…" : "Refresh prices"}</button>}
          <button type="button" className="action-button secondary" onClick={printProposal}>{archived ? `Print R${archived.revision}` : "Print / Save as PDF"}</button>
          {!locked && <button type="button" className="action-button" onClick={() => void save()} disabled={saving || !dirty}>{saving ? "Saving…" : "Save proposal"}</button>}
        </div>
      </div>
      {error && <div className="error-banner" role="alert">{error}</div>}
      {message && <p role="status" className={styles.saveState}>{message}</p>}
    </div>

    <div className={styles.page}>
      <div className={`${styles.editor} ${styles.noPrint}`}>
        {pricing.unpriced > 0 && <div className={styles.notice}>{pricing.unpriced} {pricing.unpriced === 1 ? "line has" : "lines have"} no price yet and {pricing.unpriced === 1 ? "shows" : "show"} “—”. Add {pricing.unpriced === 1 ? "it" : "them"} to the <Link href="/price-book">price book</Link> by model, or set a takeoff device for generic icons, then click Refresh prices.</div>}
        {proposal.includeLabor && priceBook.settings.laborRate == null && <div className={styles.notice}>No labor rate is set, so installation labor is $0. Set it on the <Link href="/price-book">price book</Link> page.</div>}
        {!meta.companyLogoUrl && <div className={styles.notice}>No company logo uploaded yet. Upload one in your workspace settings and it will appear on every proposal.</div>}

        <section className={styles.card}>
          <h2>Status <span className={styles.statusBadge} data-status={lifecycle.status}>{PROPOSAL_STATUS_LABELS[lifecycle.status]}</span></h2>
          <p className={styles.statusLine}><strong>{proposal.number ? displayNumber(proposal.number, lifecycle.revision) : "Number assigned on first save"}</strong>
            {lifecycle.sentAt ? ` · Sent ${shortDate(lifecycle.sentAt)}` : ""}{lifecycle.decidedAt ? ` · ${PROPOSAL_STATUS_LABELS[lifecycle.status]} ${shortDate(lifecycle.decidedAt)}` : ""}
            {locked && lifecycle.pricing ? ` · ${money(lifecycle.pricing.total)}` : ""}</p>
          <p className={styles.hint} style={{ marginTop: 2 }}>{STATUS_HELP[lifecycle.status]}</p>
          <div className={styles.statusActions}>
            {allowedActions(lifecycle.status).map(action => <button key={action} type="button" className={`action-button${ACTION_BUTTONS[action].secondary ? " secondary" : ""}`} disabled={acting || saving} onClick={() => void runAction(action)}>{action === "undo" && lifecycle.status === "EXPIRED" ? "Reopen — still waiting on customer" : ACTION_BUTTONS[action].label}</button>)}
          </div>
          {(lifecycle.status === "DRAFT" || lifecycle.status === "SENT") && emailInfo && <div className={styles.emailBox}>
            {!emailOpen ? <button type="button" className="action-button" disabled={acting || saving || emailing || !emailInfo.configured} onClick={openEmail}>{lifecycle.status === "DRAFT" ? "Email to customer" : "Email again"}</button>
              : <div className={styles.fields}>
                <Field label="Send to" full hint="Separate several addresses with commas."><input type="email" multiple value={emailTo} maxLength={500} placeholder="customer@example.com" onChange={event => setEmailTo(event.target.value)} /></Field>
                <Field label="Message (optional)" full hint="Leave blank for a short standard note. Replies go to your company email."><textarea rows={3} style={{ minHeight: 70 }} value={emailNote} maxLength={2000} onChange={event => setEmailNote(event.target.value)} /></Field>
                <div className={styles.full} style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <button type="button" className="action-button" disabled={emailing || !emailTo.trim()} onClick={() => void emailProposal()}>{emailing ? "Sending…" : lifecycle.status === "DRAFT" ? "Mark sent and email" : "Send email"}</button>
                  <button type="button" className="action-button secondary" disabled={emailing} onClick={() => setEmailOpen(false)}>Cancel</button>
                </div>
              </div>}
            {!emailInfo.configured && <p className={styles.hint}>Email is not set up on this site yet.</p>}
            {sentLink && <p className={styles.hint}>Customer link: <a href={sentLink} target="_blank" rel="noreferrer">open what they see</a> · <button type="button" className={styles.linkButton} onClick={() => void navigator.clipboard?.writeText(sentLink).then(() => setMessage("Link copied."))}>Copy link</button></p>}
          </div>}
          {emailInfo?.approval && emailInfo.approval.revision === lifecycle.revision && lifecycle.status === "APPROVED" && <div className={styles.approvalBox}>
            {/* eslint-disable-next-line @next/next/no-img-element -- private signature route */}
            <img src={emailInfo.approval.imageUrl} alt={`Signature of ${emailInfo.approval.signerName}`} />
            <span>Approved online by <strong>{[emailInfo.approval.signerName, emailInfo.approval.signerTitle].filter(Boolean).join(", ")}</strong> · {stampTime(emailInfo.approval.signedAt)}</span>
          </div>}
          {emailInfo && emailInfo.history.length > 0 && <div className={styles.history}>
            <div className={styles.field}>Emails{emailInfo.lastViewedAt ? <span className={styles.hint}> · customer opened the link {stampTime(emailInfo.lastViewedAt)}</span> : null}</div>
            {emailInfo.history.slice(0, 6).map(item => <div key={item.id} className={styles.historyRow}>
              <span><strong>{EMAIL_KINDS[item.kind] || "Email"}</strong> · {item.recipients.join(", ")}</span>
              <span>{stampTime(item.createdAt)}</span>
            </div>)}
          </div>}
          {revisions.length > 0 && <div className={styles.history}>
            <div className={styles.field}>Earlier revisions</div>
            {revisions.map(item => <div key={item.revision} className={styles.historyRow} data-active={archived?.revision === item.revision}>
              <span><strong>{item.number}</strong> · {PROPOSAL_STATUS_LABELS[item.status]}{item.sentAt ? ` · sent ${shortDate(item.sentAt)}` : ""}</span>
              <span>{money(item.total)}</span>
              {archived?.revision === item.revision
                ? <button type="button" className={styles.linkButton} onClick={() => setArchived(null)}>Back to current</button>
                : <button type="button" className={styles.linkButton} onClick={() => void viewRevision(item.revision)}>View</button>}
            </div>)}
          </div>}
        </section>

        {archived && <div className={styles.notice}>Showing revision {archived.revision} as it was archived. <button type="button" className={styles.linkButton} onClick={() => setArchived(null)}>Back to the current revision</button></div>}

        <fieldset className={styles.lockSet} disabled={locked}>
        {locked && <div className={styles.notice}>This proposal is locked because it was sent. Create a revision to make changes.</div>}
        <section className={styles.card}>
          <h2>Proposal details</h2>
          <div className={styles.fields}>
            <Field label="Proposal title" full><input value={proposal.title} maxLength={120} onChange={event => update("title", event.target.value)} /></Field>
            <Field label="Proposal number" hint="Assigned automatically."><input value={proposal.number ? displayNumber(proposal.number, lifecycle.revision) : "Assigned on first save"} readOnly /></Field>
            <Field label="Date"><input type="date" value={proposal.date} onChange={event => update("date", event.target.value)} /></Field>
            <Field label="Valid for (days)"><input type="number" min={1} max={365} value={proposal.validDays} onChange={event => update("validDays", Math.max(1, Math.min(365, Math.round(Number(event.target.value) || 1))))} /></Field>
          </div>
        </section>

        <section className={styles.card}>
          <h2>Client &amp; site</h2>
          <div className={styles.fields}>
            <Field label="Client company" full><input value={proposal.clientName} maxLength={120} onChange={event => update("clientName", event.target.value)} /></Field>
            <Field label="Contact name & title" full><input value={proposal.clientContact} maxLength={120} onChange={event => update("clientContact", event.target.value)} /></Field>
            <Field label="Email"><input type="email" value={proposal.clientEmail} maxLength={120} onChange={event => update("clientEmail", event.target.value)} /></Field>
            <Field label="Phone"><input value={proposal.clientPhone} maxLength={40} onChange={event => update("clientPhone", event.target.value)} /></Field>
            <Field label="Client mailing address" full><textarea rows={2} style={{ minHeight: 56 }} value={proposal.clientAddress} maxLength={240} onChange={event => update("clientAddress", event.target.value)} /></Field>
            <Field label="Site name"><input value={proposal.siteName} maxLength={120} onChange={event => update("siteName", event.target.value)} /></Field>
            <Field label="Site address"><input value={proposal.siteAddress} maxLength={240} onChange={event => update("siteAddress", event.target.value)} /></Field>
          </div>
        </section>

        <section className={styles.card}>
          <h2>Pricing</h2>
          <div className={styles.fields}>
            <Field label="Pricing style" full><select value={proposal.pricingStyle} onChange={event => update("pricingStyle", event.target.value as Proposal["pricingStyle"])}>{PRICING_STYLES.map(style => <option key={style} value={style}>{PRICING_STYLE_LABELS[style]}</option>)}</select></Field>
            <label className={`${styles.check} ${styles.full}`}><input type="checkbox" checked={proposal.showModels} onChange={event => update("showModels", event.target.checked)} />Show manufacturer &amp; model numbers</label>
            <label className={`${styles.check} ${styles.full}`}><input type="checkbox" checked={proposal.includeLabor} onChange={event => update("includeLabor", event.target.checked)} />Include installation labor ({priceBook.settings.laborRate == null ? "no rate set" : `$${priceBook.settings.laborRate}/hr`})</label>
            <Field label="Sales tax on materials (%)"><input type="number" min={0} max={100} step="0.001" value={proposal.taxPercent ?? ""} onChange={event => update("taxPercent", numberOrNull(event.target.value))} /></Field>
            <Field label="Deposit (%)"><input type="number" min={0} max={100} step="1" value={proposal.depositPercent ?? ""} onChange={event => update("depositPercent", numberOrNull(event.target.value))} /></Field>
          </div>
          <div style={{ marginTop: 12 }}>
            <div className={styles.field} style={{ marginBottom: 6 }}>Additional lines (permits, lift rental, discounts as negative amounts)</div>
            {adjustments.map((item, index) => <div className={styles.adjustRow} key={index}>
              <input aria-label="Description" placeholder="Description" value={item.label} maxLength={120} onChange={event => setAdjustment(index, { label: event.target.value })} />
              <input aria-label="Amount" type="number" step="0.01" placeholder="Amount" value={Number.isFinite(item.amount) ? item.amount : ""} onChange={event => setAdjustment(index, { amount: finiteOrZero(event.target.value) })} />
              <button type="button" className={styles.linkButton} onClick={() => update("adjustments", adjustments.filter((_, position) => position !== index))}>Remove</button>
            </div>)}
            {adjustments.length < 12 && <button type="button" className={styles.linkButton} onClick={() => update("adjustments", [...adjustments, { label: "", amount: 0 }])}>＋ Add a line</button>}
            <p className={styles.hint}>Line prices come from your price book and update automatically when the takeoff changes. Lines without a description are not saved.</p>
          </div>
        </section>

        <section className={styles.card}>
          <h2>Proposal text</h2>
          <p className={styles.hint} style={{ marginTop: 0 }}>Start a line with “- ” to make a bullet point.</p>
          <div className={styles.fields}>
            <Field label="Introduction" full><textarea value={proposal.intro} onChange={event => update("intro", event.target.value)} /></Field>
            <Field label="Scope of work" full><textarea style={{ minHeight: 150 }} value={proposal.scope} onChange={event => update("scope", event.target.value)} /></Field>
            <div className={styles.full}><button type="button" className={styles.linkButton} onClick={() => { if (window.confirm("Replace the scope of work with a summary built from the current takeoff?")) update("scope", defaultScope(estimate)); }}>Rebuild scope from takeoff</button></div>
            <Field label="Exclusions" full><textarea style={{ minHeight: 150 }} value={proposal.exclusions} onChange={event => update("exclusions", event.target.value)} /></Field>
            <Field label="Terms & conditions" full hint="Have your standard terms reviewed by your own attorney before relying on them."><textarea style={{ minHeight: 150 }} value={proposal.terms} onChange={event => update("terms", event.target.value)} /></Field>
            <Field label="Signer name"><input value={proposal.signerName} maxLength={120} onChange={event => update("signerName", event.target.value)} /></Field>
            <Field label="Signer title"><input value={proposal.signerTitle} maxLength={120} onChange={event => update("signerTitle", event.target.value)} /></Field>
            <div className={styles.full}><button type="button" className={styles.linkButton} onClick={applyCompanyDefaults}>Use company defaults for exclusions, terms &amp; signer</button></div>
          </div>
        </section>
        </fieldset>

        <section className={styles.card}>
          <details>
            <summary>Company proposal settings</summary>
            <p className={styles.hint}>Your letterhead and the defaults for new proposals. {meta.canManageSettings ? "Changes here apply to every proposal in the workspace." : "Only workspace owners and admins can change these."}</p>
            <fieldset disabled={!meta.canManageSettings || savingSettings} style={{ border: 0, padding: 0, margin: "10px 0 0" }}>
              <div className={styles.fields}>
                <Field label="Company name" full><input value={settings.companyName} maxLength={120} onChange={event => updateSettings("companyName", event.target.value)} /></Field>
                <Field label="Address" full><textarea rows={2} style={{ minHeight: 56 }} value={settings.address} maxLength={240} onChange={event => updateSettings("address", event.target.value)} /></Field>
                <Field label="Phone"><input value={settings.phone} maxLength={40} onChange={event => updateSettings("phone", event.target.value)} /></Field>
                <Field label="Email"><input type="email" value={settings.email} maxLength={120} onChange={event => updateSettings("email", event.target.value)} /></Field>
                <Field label="Website"><input value={settings.website} maxLength={120} onChange={event => updateSettings("website", event.target.value)} /></Field>
                <Field label="Brand color"><input type="color" value={settings.accentColor} onChange={event => updateSettings("accentColor", event.target.value)} /></Field>
                <Field label="License numbers" full><input value={settings.license} maxLength={240} placeholder="e.g. IL PERC Agency Lic. #127.000000" onChange={event => updateSettings("license", event.target.value)} /></Field>
                <Field label="Default introduction" full hint="Leave blank for the standard introduction. You can use {client}, {site}, {project}, and {company}."><textarea value={settings.intro} onChange={event => updateSettings("intro", event.target.value)} /></Field>
                <Field label="Default exclusions" full><textarea value={settings.exclusions} onChange={event => updateSettings("exclusions", event.target.value)} /></Field>
                <Field label="Default terms" full><textarea value={settings.terms} onChange={event => updateSettings("terms", event.target.value)} /></Field>
                <Field label="Default valid days"><input type="number" min={1} max={365} value={settings.validDays} onChange={event => updateSettings("validDays", Math.max(1, Math.min(365, Math.round(Number(event.target.value) || 1))))} /></Field>
                <Field label="Default deposit (%)"><input type="number" min={0} max={100} value={settings.depositPercent ?? ""} onChange={event => updateSettings("depositPercent", numberOrNull(event.target.value))} /></Field>
                <Field label="Default sales tax (%)"><input type="number" min={0} max={100} step="0.001" value={settings.taxPercent ?? ""} onChange={event => updateSettings("taxPercent", numberOrNull(event.target.value))} /></Field>
                <Field label="Default signer name"><input value={settings.signerName} maxLength={120} onChange={event => updateSettings("signerName", event.target.value)} /></Field>
                <Field label="Default signer title" full><input value={settings.signerTitle} maxLength={120} onChange={event => updateSettings("signerTitle", event.target.value)} /></Field>
              </div>
            </fieldset>
            {meta.canManageSettings && <div style={{ marginTop: 12 }}><button type="button" className="action-button" disabled={!settingsDirty || savingSettings} onClick={() => void saveSettings()}>{savingSettings ? "Saving…" : "Save company settings"}</button></div>}
          </details>
        </section>
      </div>

      <div className={styles.previewPane}>
        <ProposalDocument proposal={{ ...shown.proposal, number: shownNumber }} settings={settings} pricing={shown.pricing} logoUrl={meta.companyLogoUrl}
          acceptance={emailInfo?.approval && emailInfo.approval.revision === shown.revision && (archived || lifecycle.status === "APPROVED") ? emailInfo.approval : null} />
      </div>
    </div>
  </div>;
}
