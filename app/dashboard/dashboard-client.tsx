"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { roleDetails, type ProjectRole } from "../lib/access";

type ProjectSummary = {
  id: string;
  organizationId: string | null;
  organizationName: string | null;
  name: string;
  siteName: string;
  address: string;
  companyName: string;
  status: "ACTIVE" | "STORED";
  role: ProjectRole;
  updatedAt: number;
  printCount: number;
  memberCount: number;
};

type WorkspaceSummary = { id: string; name: string; slug: string; role: ProjectRole; updatedAt: number; memberCount: number; projectCount: number };

export function DashboardClient() {
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [workspaces, setWorkspaces] = useState<WorkspaceSummary[]>([]);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState("all");
  const [query, setQuery] = useState("");
  const [projectShelf, setProjectShelf] = useState<"ACTIVE" | "STORED">("ACTIVE");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showCreate, setShowCreate] = useState(false);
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
    const task = window.setTimeout(() => void loadProjects(), 0);
    return () => window.clearTimeout(task);
  }, [loadProjects]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return projects.filter((project) => {
      if (activeWorkspaceId !== "all" && project.organizationId !== activeWorkspaceId) return false;
      if ((project.status === "STORED" ? "STORED" : "ACTIVE") !== projectShelf) return false;
      return !needle || [project.name, project.siteName, project.address, project.companyName, project.organizationName].join(" ").toLowerCase().includes(needle);
    });
  }, [activeWorkspaceId, projectShelf, projects, query]);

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
        <div><p className="page-kicker">Independent company workspaces</p><h1 className="page-title">Your projects</h1><p className="page-subtitle">Each company workspace keeps its users, projects, prints, and permissions separate.</p></div>
        <div className="page-actions"><Link className="action-button secondary" href="/team">Manage company</Link><button className="action-button" onClick={() => setShowCreate(true)}><b>＋</b> Create new project</button></div>
      </div>

      {error && <div className="error-banner" role="alert">{error}</div>}

      <nav className="project-shelf-tabs" aria-label="Project storage">
        <button type="button" className={projectShelf === "ACTIVE" ? "active" : ""} aria-pressed={projectShelf === "ACTIVE"} onClick={() => setProjectShelf("ACTIVE")}><span>Active projects</span><b>{shelfCounts.ACTIVE}</b></button>
        <button type="button" className={projectShelf === "STORED" ? "active" : ""} aria-pressed={projectShelf === "STORED"} onClick={() => setProjectShelf("STORED")}><span>Stored projects</span><b>{shelfCounts.STORED}</b></button>
      </nav>

      <div className="dashboard-toolbar">
        <label className="workspace-filter"><span className="sr-only">Filter by company workspace</span><select value={activeWorkspaceId} onChange={(event) => setActiveWorkspaceId(event.target.value)}><option value="all">All company workspaces</option>{workspaces.map((workspace) => <option value={workspace.id} key={workspace.id}>{workspace.name}</option>)}</select></label>
        <label className="search-box"><span className="sr-only">Search projects</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search by project, site, or address…" /></label>
        <span className="toolbar-meta">{filtered.length} {filtered.length === 1 ? "project" : "projects"}</span>
      </div>

      <section className="project-grid" aria-label="Projects">
        {loading ? <div className="loading-line" /> : filtered.length ? filtered.map((project) => (
          <article className={`project-card${project.status === "STORED" ? " stored" : ""}`} key={project.id}>
            <Link className="project-card-main" href={`/projects/${project.id}`}>
              <div className="project-thumb"><span className="role-chip">{roleDetails[project.role].label}</span>{project.status === "STORED" && <span className="stored-chip">Stored</span>}</div>
              <div className="project-card-body">
                <span className="project-workspace">{project.organizationName || "Personal workspace"}</span><h3>{project.name}</h3><p className="site">{project.siteName || project.address || "Site details not set"}</p>
                <div className="project-stats"><span><b>{project.printCount}</b> prints</span><span><b>{project.memberCount}</b> users</span></div>
              </div>
            </Link>
            <div className="project-card-footer"><span>Updated {relativeDate(project.updatedAt)}</span><div><button type="button" className="project-store-action" disabled={movingProjectId === project.id} onClick={() => void moveProject(project)}>{movingProjectId === project.id ? "Moving…" : project.status === "STORED" ? "Restore" : "Store"}</button><Link className="project-open" href={`/projects/${project.id}`}>Open →</Link></div></div>
          </article>
        )) : (
          <div className="empty-state"><div className="empty-icon">⌗</div><h3>{query ? "No matching projects" : projectShelf === "STORED" ? "No stored projects" : "Start your first project"}</h3><p>{query ? "Try a different project or site name." : projectShelf === "STORED" ? "Move completed or older projects here whenever you want to keep them out of the active list." : "Add the site details now, then upload one or more prints."}</p>{!query && projectShelf === "ACTIVE" && <button className="action-button" onClick={() => setShowCreate(true)}>Create a project</button>}</div>
        )}
      </section>

      <section className="permission-panel" id="permissions">
        <h2>User levels</h2><p>Permissions are checked on the server for every project action—not only hidden in the interface.</p>
        <div className="permission-grid">
          {(Object.entries(roleDetails) as [ProjectRole, (typeof roleDetails)[ProjectRole]][]).map(([role, details]) => <article className="permission-card" key={role}><strong>{details.label}</strong><span>{details.short}</span><p>{details.description}</p></article>)}
        </div>
      </section>

      {showCreate && <CreateProjectModal workspaces={workspaces} preferredWorkspaceId={activeWorkspaceId === "all" ? "" : activeWorkspaceId} onClose={() => setShowCreate(false)} onCreated={(project) => { setProjects((current) => [project, ...current]); setShowCreate(false); }} />}
    </div>
  );
}

function CreateProjectModal({ workspaces, preferredWorkspaceId, onClose, onCreated }: { workspaces: WorkspaceSummary[]; preferredWorkspaceId: string; onClose: () => void; onCreated: (project: ProjectSummary) => void }) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setError("");
    const form = new FormData(event.currentTarget);
    try {
      const response = await fetch("/api/projects", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(Object.fromEntries(form)) });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Project could not be created.");
      onCreated(payload.project);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Project could not be created."); setSaving(false); }
  }

  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><form className="modal" onSubmit={submit}>
    <div className="modal-head"><div><p className="page-kicker">New project</p><h2>Create a project</h2></div><button className="icon-button" type="button" onClick={onClose} aria-label="Close">×</button></div>
    <div className="form-grid">
      <div className="form-field full"><label htmlFor="organizationId">Company workspace *</label><select id="organizationId" name="organizationId" defaultValue={preferredWorkspaceId || workspaces.find((workspace) => workspace.role === "OWNER" || workspace.role === "ADMIN" || workspace.role === "DESIGNER")?.id || ""} required><option value="" disabled>Select a workspace</option>{workspaces.filter((workspace) => workspace.role === "OWNER" || workspace.role === "ADMIN" || workspace.role === "DESIGNER").map((workspace) => <option value={workspace.id} key={workspace.id}>{workspace.name}</option>)}</select><small>Projects and prints remain isolated inside this company workspace.</small></div>
      <div className="form-field full"><label htmlFor="name">Project name *</label><input id="name" name="name" required autoFocus placeholder="Riverside Medical Renovation" /></div>
      <div className="form-field"><label htmlFor="siteName">Site name</label><input id="siteName" name="siteName" placeholder="Riverside Medical" /></div>
      <div className="form-field"><label htmlFor="companyName">Company name</label><input id="companyName" name="companyName" placeholder="Your company" /></div>
      <div className="form-field full"><label htmlFor="address">Site address</label><input id="address" name="address" placeholder="123 Main Street, City, State" /></div>
    </div>
    {error && <div className="error-banner" style={{ margin: "0 24px" }}>{error}</div>}
    <div className="modal-actions"><button type="button" className="action-button secondary" onClick={onClose}>Cancel</button><button className="action-button" disabled={saving}>{saving ? "Creating…" : "Create project"}</button></div>
  </form></div>;
}

function relativeDate(timestamp: number) {
  const days = Math.max(0, Math.floor((Date.now() - timestamp) / 86_400_000));
  if (days === 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 30) return `${days} days ago`;
  return new Date(timestamp).toLocaleDateString();
}
