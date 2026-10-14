"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { canViewPricing, roleDetails, type ProjectRole } from "../lib/access";
import { PROPOSAL_STATUS_LABELS, daysSince, summarizeProposals, type ProposalSummary } from "../lib/proposal-lifecycle";
import { INSTALL_STATUS_LABELS, type InstallSummary } from "../lib/install-jobs";
import { CustomerPicker, customerRequest, type CustomerChoice } from "../components/customer-picker";
import { siteLabel, type CustomerSite } from "../lib/customer-sites";

type ProjectSummary = {
  id: string;
  organizationId: string | null;
  organizationName: string | null;
  customerId: string | null;
  customerName: string;
  name: string;
  siteName: string;
  address: string;
  companyName: string;
  status: "ACTIVE" | "STORED";
  role: ProjectRole;
  updatedAt: number;
  printCount: number;
  memberCount: number;
  proposal?: ProposalSummary | null;
  install?: InstallSummary | null;
};
const money = (value: number) => value.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });

type WorkspaceSummary = { id: string; name: string; slug: string; role: ProjectRole; updatedAt: number; memberCount: number; projectCount: number };
type CreateRequest = { workspaceId: string; customerId: string; siteId?: string };
const canCreate = (role: ProjectRole) => role === "OWNER" || role === "ADMIN" || role === "DESIGNER";

export function DashboardClient() {
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [workspaces, setWorkspaces] = useState<WorkspaceSummary[]>([]);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState("all");
  const [customerFilter, setCustomerFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [projectShelf, setProjectShelf] = useState<"ACTIVE" | "STORED">("ACTIVE");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [create, setCreate] = useState<CreateRequest | null>(null);
  const [movingProjectId, setMovingProjectId] = useState("");

  const shelfCounts = useMemo(() => projects.reduce((counts, project) => {
    if (activeWorkspaceId !== "all" && project.organizationId !== activeWorkspaceId) return counts;
    counts[project.status === "STORED" ? "STORED" : "ACTIVE"] += 1;
    return counts;
  }, { ACTIVE: 0, STORED: 0 }), [activeWorkspaceId, projects]);

  const loadProjects = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [projectResponse, workspaceResponse] = await Promise.all([fetch("/api/projects", { cache: "no-store" }), fetch("/api/workspaces", { cache: "no-store" })]);
      const [projectPayload, workspacePayload] = await Promise.all([projectResponse.json(), workspaceResponse.json()]);
      if (!projectResponse.ok) throw new Error(projectPayload.error || "Projects could not be loaded.");
      if (!workspaceResponse.ok) throw new Error(workspacePayload.error || "Workspaces could not be loaded.");
      setProjects(projectPayload.projects); setWorkspaces(workspacePayload.workspaces);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Projects could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const task = window.setTimeout(() => {
      void loadProjects();
      // "New project" on a customer's page links here with ?new=1&workspace=…&customer=…
      const params = new URLSearchParams(window.location.search);
      if (params.get("new") === "1") {
        setCreate({ workspaceId: params.get("workspace") || "", customerId: params.get("customer") || "", siteId: params.get("site") || "" });
        window.history.replaceState(null, "", window.location.pathname);
      }
    }, 0);
    return () => window.clearTimeout(task);
  }, [loadProjects]);

  const customerOptions = useMemo(() => {
    const names = new Map<string, string>();
    for (const project of projects) if (project.customerId && (activeWorkspaceId === "all" || project.organizationId === activeWorkspaceId)) names.set(project.customerId, project.customerName);
    return [...names.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [activeWorkspaceId, projects]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return projects.filter((project) => {
      if (activeWorkspaceId !== "all" && project.organizationId !== activeWorkspaceId) return false;
      if ((project.status === "STORED" ? "STORED" : "ACTIVE") !== projectShelf) return false;
      if (customerFilter === "none" ? project.customerId : customerFilter !== "all" && project.customerId !== customerFilter) return false;
      return !needle || [project.name, project.siteName, project.address, project.companyName, project.customerName, project.organizationName].join(" ").toLowerCase().includes(needle);
    });
  }, [activeWorkspaceId, customerFilter, projectShelf, projects, query]);

  // Board totals for the selected workspace across both shelves, so stored jobs still count toward the year.
  const inWorkspace = useMemo(() => projects.filter((project) => activeWorkspaceId === "all" || project.organizationId === activeWorkspaceId), [activeWorkspaceId, projects]);
  const seesPricing = workspaces.some((workspace) => (activeWorkspaceId === "all" || workspace.id === activeWorkspaceId) && canViewPricing(workspace.role));
  const bids = useMemo(() => summarizeProposals(inWorkspace.flatMap((project) => project.proposal ? [project.proposal] : [])), [inWorkspace]);
  const openInstalls = useMemo(() => inWorkspace.filter((project) => project.install && project.install.status !== "COMPLETE")
    .sort((a, b) => (a.install?.scheduledDate || "9999").localeCompare(b.install?.scheduledDate || "9999")), [inWorkspace]);
  // Open service calls across the user's workspaces (the board shows them for every role).
  const [openTickets, setOpenTickets] = useState<number | null>(null);
  useEffect(() => {
    let cancelled = false;
    const task = window.setTimeout(async () => {
      try { const payload = await (await fetch("/api/tickets", { cache: "no-store" })).json(); if (!cancelled && Array.isArray(payload.tickets)) setOpenTickets(payload.tickets.filter((ticket: { status: string; workspaceId: string }) => ticket.status !== "COMPLETED" && (activeWorkspaceId === "all" || ticket.workspaceId === activeWorkspaceId)).length); }
      catch { /* the tile simply stays hidden */ }
    }, 0);
    return () => { cancelled = true; window.clearTimeout(task); };
  }, [activeWorkspaceId]);
  const waiting = useMemo(() => inWorkspace.filter((project) => project.proposal?.status === "SENT").sort((a, b) => (a.proposal?.sentAt ?? 0) - (b.proposal?.sentAt ?? 0)), [inWorkspace]);

  async function moveProject(project: ProjectSummary) {
    const status = project.status === "STORED" ? "ACTIVE" : "STORED";
    setMovingProjectId(project.id); setError("");
    try {
      const response = await fetch(`/api/projects/${project.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ status }) });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Project could not be moved.");
      setProjects((current) => current.map((item) => item.id === project.id ? { ...item, status, updatedAt: payload.project?.updatedAt || Date.now() } : item));
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Project could not be moved."); }
    finally { setMovingProjectId(""); }
  }

  return (
    <div className="app-main">
      <div className="page-title-row">
        <div><p className="page-kicker">{activeWorkspaceId === "all" ? (workspaces.length === 1 ? workspaces[0].name : "All workspaces") : workspaces.find((workspace) => workspace.id === activeWorkspaceId)?.name}</p><h1 className="page-title">Today&apos;s board</h1></div>
        <div className="page-actions home-actions">{seesPricing && <Link className="action-button secondary" href="/price-book">Price book</Link>}<button className="action-button" onClick={() => setCreate({ workspaceId: activeWorkspaceId === "all" ? "" : activeWorkspaceId, customerId: customerFilter !== "all" && customerFilter !== "none" ? customerFilter : "" })}><b>＋</b> Create new project</button></div>
      </div>

      {error && <div className="error-banner" role="alert">{error}</div>}


      <div className="home-kpis" aria-label="Totals">
        {seesPricing && <Link href="/proposals?status=SENT"><b>{money(bids.openTotal)}</b><span>Open bids ({bids.openCount})</span></Link>}
        {seesPricing && <Link href="/proposals?status=APPROVED"><b>{money(bids.wonTotal)}</b><span>Won in {new Date().getFullYear()} ({bids.wonCount})</span></Link>}
        <Link href="/installs"><b>{openInstalls.length}</b><span>Active installs</span></Link>
        {!seesPricing && <button type="button" onClick={() => setProjectShelf("ACTIVE")}><b>{shelfCounts.ACTIVE}</b><span>Active projects</span></button>}
        {openTickets != null && <Link href="/service"><b>{openTickets}</b><span>Open service calls</span></Link>}
      </div>

      {seesPricing && <section className="panel home-waiting">
        <div className="panel-head"><div><h2>Waiting on approval</h2><p>{waiting.length ? "Sent proposals, oldest first. Follow up on the ones that have sat the longest." : "No proposals out right now. Mark a proposal as sent and it shows up here."}</p></div><Link className="action-button secondary" href="/proposals">All proposals</Link></div>
        {!!waiting.length && <div className="home-list">{waiting.map((project) => <Link key={project.id} href={`/projects/${project.id}/proposal`}>
          <span className="home-list-main"><b>{project.name}</b><small>{project.proposal?.number} · {project.customerName || "No customer"}</small></span>
          <span className="home-list-side"><b>{project.proposal?.total != null ? money(project.proposal.total) : "—"}</b><small>{project.proposal?.sentAt ? `sent ${relativeDate(project.proposal.sentAt)}` : ""}{project.proposal?.sentAt && daysSince(project.proposal.sentAt) >= 14 ? " · follow up" : ""}</small></span>
        </Link>)}</div>}
      </section>}

      {!!openInstalls.length && <section className="panel home-waiting">
        <div className="panel-head"><div><h2>Upcoming installs</h2><p>Open install jobs, soonest first.</p></div><Link className="action-button secondary" href="/installs">All installs</Link></div>
        <div className="home-list">{openInstalls.slice(0, 6).map((project) => <Link key={project.id} href={`/projects/${project.id}?tab=install`}>
          <span className="home-list-main"><b>{project.name}</b><small>{project.install?.number} · {INSTALL_STATUS_LABELS[project.install!.status]} · {project.customerName || "No customer"}</small></span>
          <span className="home-list-side"><b>{project.install?.scheduledDate ? new Date(`${project.install.scheduledDate}T12:00:00`).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" }) : "No date"}</b><small>{project.install?.techEmails.length ? `${project.install.techEmails.length} on crew` : "No crew yet"}</small></span>
        </Link>)}</div>
      </section>}

      <h2 className="home-section-title">Projects</h2>
      <nav className="project-shelf-tabs" aria-label="Project storage">
        <button type="button" className={projectShelf === "ACTIVE" ? "active" : ""} aria-pressed={projectShelf === "ACTIVE"} onClick={() => setProjectShelf("ACTIVE")}><span>Active projects</span><b>{shelfCounts.ACTIVE}</b></button>
        <button type="button" className={projectShelf === "STORED" ? "active" : ""} aria-pressed={projectShelf === "STORED"} onClick={() => setProjectShelf("STORED")}><span>Stored projects</span><b>{shelfCounts.STORED}</b></button>
      </nav>

      <div className="dashboard-toolbar">
        {workspaces.length > 1 && <label className="workspace-filter"><span className="sr-only">Filter by company workspace</span><select value={activeWorkspaceId} onChange={(event) => { setActiveWorkspaceId(event.target.value); setCustomerFilter("all"); }}><option value="all">All company workspaces</option>{workspaces.map((workspace) => <option value={workspace.id} key={workspace.id}>{workspace.name}</option>)}</select></label>}
        <label className="workspace-filter"><span className="sr-only">Filter by customer</span><select value={customerFilter} onChange={(event) => setCustomerFilter(event.target.value)}><option value="all">All customers</option>{customerOptions.map(([id, name]) => <option value={id} key={id}>{name}</option>)}<option value="none">No customer</option></select></label>
        <label className="search-box"><span className="sr-only">Search projects</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search by project, customer, site, or address…" /></label>
        <span className="toolbar-meta">{filtered.length} {filtered.length === 1 ? "project" : "projects"}</span>
      </div>

      <section className="project-grid" aria-label="Projects">
        {loading ? <div className="loading-line" /> : filtered.length ? filtered.map((project) => (
          <article className={`project-card${project.status === "STORED" ? " stored" : ""}`} key={project.id}>
            <Link className="project-card-main" href={`/projects/${project.id}`}>
              <div className="project-thumb"><span className="role-chip">{roleDetails[project.role].label}</span>{project.status === "STORED" && <span className="stored-chip">Stored</span>}</div>
              <div className="project-card-body">
                <span className="project-workspace">{project.customerName || "No customer"}{project.organizationName ? ` · ${project.organizationName}` : ""}</span><h3>{project.name}</h3><p className="site">{project.siteName || project.address || "Site details not set"}</p>
                {project.proposal && <p className="project-proposal"><span className="proposal-chip" data-status={project.proposal.status}>{PROPOSAL_STATUS_LABELS[project.proposal.status]}</span>{project.proposal.number}{project.proposal.total != null ? ` · ${money(project.proposal.total)}` : ""}</p>}
                <div className="project-stats"><span><b>{project.printCount}</b> prints</span><span><b>{project.memberCount}</b> users</span></div>
              </div>
            </Link>
            <div className="project-card-footer"><span>Updated {relativeDate(project.updatedAt)}</span><div><button type="button" className="project-store-action" disabled={movingProjectId === project.id} onClick={() => void moveProject(project)}>{movingProjectId === project.id ? "Moving…" : project.status === "STORED" ? "Restore" : "Store"}</button><Link className="project-open" href={`/projects/${project.id}`}>Open →</Link></div></div>
          </article>
        )) : (
          <div className="empty-state"><div className="empty-icon">⌗</div><h3>{query || customerFilter !== "all" ? "No matching projects" : projectShelf === "STORED" ? "No stored projects" : "Start your first project"}</h3><p>{query || customerFilter !== "all" ? "Try a different search or customer." : projectShelf === "STORED" ? "Move completed or older projects here whenever you want to keep them out of the active list." : "Pick the customer and site details, then upload one or more prints."}</p>{!query && customerFilter === "all" && projectShelf === "ACTIVE" && <button className="action-button" onClick={() => setCreate({ workspaceId: activeWorkspaceId === "all" ? "" : activeWorkspaceId, customerId: "" })}>Create a project</button>}</div>
        )}
      </section>

      <section className="permission-panel" id="permissions">
        <h2>User levels</h2><p>Permissions are checked on the server for every project action—not only hidden in the interface.</p>
        <div className="permission-grid">
          {(Object.entries(roleDetails) as [ProjectRole, (typeof roleDetails)[ProjectRole]][]).map(([role, details]) => <article className="permission-card" key={role}><strong>{details.label}</strong><span>{details.short}</span><p>{details.description}</p></article>)}
        </div>
      </section>

      {create && <CreateProjectModal workspaces={workspaces} request={create} onClose={() => setCreate(null)} onCreated={(project) => { setProjects((current) => [project, ...current]); setCreate(null); }} />}
    </div>
  );
}

function CreateProjectModal({ workspaces, request, onClose, onCreated }: { workspaces: WorkspaceSummary[]; request: CreateRequest; onClose: () => void; onCreated: (project: ProjectSummary) => void }) {
  const editable = workspaces.filter((workspace) => canCreate(workspace.role));
  const [workspaceId, setWorkspaceId] = useState(() => editable.find((workspace) => workspace.id === request.workspaceId)?.id || editable[0]?.id || "");
  const [customer, setCustomer] = useState<CustomerChoice>({ mode: "existing", customerId: request.customerId });
  // The chosen customer's sites; "" means type a new site below.
  const [sites, setSites] = useState<CustomerSite[]>([]);
  const [siteId, setSiteId] = useState(request.siteId || "");
  const existingCustomerId = customer.mode === "existing" ? customer.customerId : "";
  useEffect(() => {
    let cancelled = false;
    const task = window.setTimeout(async () => {
      if (!workspaceId || !existingCustomerId) { setSites([]); setSiteId(""); return; }
      try {
        const response = await fetch(`/api/workspaces/${workspaceId}/customers/${existingCustomerId}/sites`, { cache: "no-store" });
        const payload = await response.json();
        if (cancelled || !response.ok) return;
        const active = (payload.sites as CustomerSite[]).filter((site) => !site.archived);
        setSites(active);
        setSiteId((current) => active.some((site) => site.id === current) ? current : active.length === 1 ? active[0].id : "");
      } catch { if (!cancelled) setSites([]); }
    }, 0);
    return () => { cancelled = true; window.clearTimeout(task); };
  }, [workspaceId, existingCustomerId]);
  const chosenSite = sites.find((site) => site.id === siteId) || null;
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError("");
    const customerPart = customerRequest(customer);
    if ("error" in customerPart) { setError(customerPart.error); return; }
    setSaving(true);
    const form = new FormData(event.currentTarget);
    const body = { name: form.get("name"), siteName: chosenSite ? chosenSite.name : form.get("siteName"), address: chosenSite ? chosenSite.address : form.get("address"), siteId: chosenSite?.id, companyName: form.get("companyName"), organizationId: workspaceId, ...customerPart.body };
    try {
      const response = await fetch("/api/projects", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Project could not be created.");
      onCreated(payload.project);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Project could not be created."); setSaving(false); }
  }

  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><form className="modal" onSubmit={submit}>
    <div className="modal-head"><div><p className="page-kicker">New project</p><h2>Create a project</h2></div><button className="icon-button" type="button" onClick={onClose} aria-label="Close">×</button></div>
    <div className="form-grid">
      {editable.length > 1 && <div className="form-field full"><label htmlFor="organizationId">Company workspace *</label><select id="organizationId" value={workspaceId} onChange={(event) => { setWorkspaceId(event.target.value); setCustomer({ mode: "existing", customerId: "" }); }} required><option value="" disabled>Select a workspace</option>{editable.map((workspace) => <option value={workspace.id} key={workspace.id}>{workspace.name}</option>)}</select><small>Customers, projects, and prints remain isolated inside this company workspace.</small></div>}
      {workspaceId ? <CustomerPicker workspaceId={workspaceId} choice={customer} onChange={setCustomer} /> : <div className="form-field full"><small>You need Owner, Admin, or Designer access in a workspace to create projects.</small></div>}
      <div className="form-field full"><label htmlFor="name">Project name *</label><input id="name" name="name" required placeholder="Riverside Medical Renovation" /></div>
      {!!sites.length && <div className="form-field full"><label htmlFor="siteId">Site</label><select id="siteId" value={siteId} onChange={(event) => setSiteId(event.target.value)}>{sites.map((site) => <option key={site.id} value={site.id}>{siteLabel(site)}{site.name && site.address ? ` · ${site.address}` : ""}</option>)}<option value="">＋ New site…</option></select>{chosenSite && <small>{[chosenSite.address, chosenSite.contactName, chosenSite.phone].filter(Boolean).join(" · ") || "No address on file for this site."}</small>}</div>}
      {!chosenSite && <>
        <div className="form-field"><label htmlFor="siteName">Site name</label><input id="siteName" name="siteName" placeholder="Riverside Medical – North Clinic" /></div>
        <div className="form-field full"><label htmlFor="address">Site address</label><input id="address" name="address" placeholder="123 Main Street, City, State" />{customer.mode !== "none" && <small>Matched to this customer's site with the same name and address, or saved as a new site.</small>}</div>
      </>}
      <div className="form-field"><label htmlFor="companyName">Your company name</label><input id="companyName" name="companyName" placeholder="Defaults to your workspace name" /></div>
    </div>
    {error && <div className="error-banner" style={{ margin: "0 24px" }} role="alert">{error}</div>}
    <div className="modal-actions"><button type="button" className="action-button secondary" onClick={onClose}>Cancel</button><button className="action-button" disabled={saving || !workspaceId}>{saving ? "Creating…" : "Create project"}</button></div>
  </form></div>;
}

function relativeDate(timestamp: number) {
  const days = Math.max(0, Math.floor((Date.now() - timestamp) / 86_400_000));
  if (days === 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 30) return `${days} days ago`;
  return new Date(timestamp).toLocaleDateString();
}
