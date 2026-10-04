"use client";

import Image from "next/image";
import { FormEvent, useCallback, useEffect, useState } from "react";
import { roleDetails, type ProjectRole } from "@/app/lib/access";

type Workspace = { id: string; name: string; slug: string; role: ProjectRole; logoUrl: string | null; memberCount: number; projectCount: number };
type Member = { email: string; displayName: string; role: ProjectRole; addedAt: number };

export function TeamClient() {
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState("");
  const [members, setMembers] = useState<Member[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [currentUserEmail, setCurrentUserEmail] = useState("");
  const [removingMember, setRemovingMember] = useState("");
  const [updatingMember, setUpdatingMember] = useState("");
  const activeWorkspace = workspaces.find((workspace) => workspace.id === activeWorkspaceId) || null;

  const loadWorkspaces = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const response = await fetch("/api/workspaces", { cache: "no-store" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Company workspaces could not be loaded.");
      const next = payload.workspaces as Workspace[];
      setWorkspaces(next); setActiveWorkspaceId((current) => next.some((workspace) => workspace.id === current) ? current : (next[0]?.id || ""));
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Company workspaces could not be loaded."); }
    finally { setLoading(false); }
  }, []);

  const loadMembers = useCallback(async (workspaceId: string) => {
    if (!workspaceId) { setMembers([]); return; }
    setError("");
    try {
      const response = await fetch(`/api/workspaces/${workspaceId}/members`, { cache: "no-store" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Workspace members could not be loaded.");
      setMembers(payload.members); setCurrentUserEmail(payload.currentUserEmail || "");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Workspace members could not be loaded."); }
  }, []);

  useEffect(() => { const task = window.setTimeout(() => void loadWorkspaces(), 0); return () => window.clearTimeout(task); }, [loadWorkspaces]);
  useEffect(() => { const task = window.setTimeout(() => void loadMembers(activeWorkspaceId), 0); return () => window.clearTimeout(task); }, [activeWorkspaceId, loadMembers]);

  async function removeMember(member: Member) {
    if (!activeWorkspace || removingMember) return;
    if (!confirm(`Remove ${member.displayName || member.email} from ${activeWorkspace.name} and all of its projects?`)) return;
    setRemovingMember(member.email); setError("");
    try {
      const response = await fetch(`/api/workspaces/${activeWorkspace.id}/members?email=${encodeURIComponent(member.email)}`, { method: "DELETE" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "The workspace member could not be removed.");
      setMembers((current) => current.filter((item) => item.email !== member.email));
      setWorkspaces((current) => current.map((workspace) => workspace.id === activeWorkspace.id ? { ...workspace, memberCount: Math.max(1, workspace.memberCount - 1) } : workspace));
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The workspace member could not be removed."); }
    finally { setRemovingMember(""); }
  }

  async function updateMemberRole(member: Member, role: ProjectRole) {
    if (!activeWorkspace || updatingMember || role === member.role) return;
    setUpdatingMember(member.email); setError("");
    try {
      const response = await fetch(`/api/workspaces/${activeWorkspace.id}/members`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: member.email, role }) });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "The workspace user level could not be changed.");
      setMembers((current) => current.map((item) => item.email === member.email ? { ...item, role } : item));
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The workspace user level could not be changed."); }
    finally { setUpdatingMember(""); }
  }

  return <div className="app-main">
    <div className="page-title-row"><div><p className="page-kicker">Independent account foundation</p><h1 className="page-title">Company workspaces</h1><p className="page-subtitle">Every company has isolated projects, prints, users, and role-based permissions.</p></div><button className="action-button" onClick={() => setShowCreate(true)}>＋ New company workspace</button></div>
    {error && <div className="error-banner" role="alert">{error}</div>}
    <div className="workspace-admin-grid">
      <aside className="panel workspace-list-panel">
        <div className="panel-head"><div><h2>Your workspaces</h2><p>Select the company you want to manage.</p></div></div>
        {loading ? <div className="loading-line" /> : <div className="workspace-list">{workspaces.map((workspace) => <button type="button" key={workspace.id} className={workspace.id === activeWorkspaceId ? "active" : ""} onClick={() => setActiveWorkspaceId(workspace.id)}><span><strong>{workspace.name}</strong><small>{roleDetails[workspace.role].label}</small></span><em>{workspace.projectCount} projects · {workspace.memberCount} users</em></button>)}</div>}
      </aside>
      <section className="panel workspace-members-panel">
        <div className="panel-head"><div><h2>{activeWorkspace?.name || "Workspace members"}</h2><p>Access applies only to this company workspace.</p></div>{activeWorkspace && <span className="workspace-role-badge">{roleDetails[activeWorkspace.role].label}</span>}</div>
        {activeWorkspace && <WorkspaceLogoForm key={activeWorkspace.id} workspace={activeWorkspace} onChanged={(logoUrl) => setWorkspaces((current) => current.map((workspace) => workspace.id === activeWorkspace.id ? { ...workspace, logoUrl } : workspace))} />}
        {activeWorkspace && (activeWorkspace.role === "OWNER" || activeWorkspace.role === "ADMIN") && <InviteMemberForm workspaceId={activeWorkspace.id} currentRole={activeWorkspace.role} onAdded={(member) => { setMembers((current) => [member, ...current.filter((item) => item.email !== member.email)]); setWorkspaces((current) => current.map((workspace) => workspace.id === activeWorkspace.id ? { ...workspace, memberCount: Math.max(workspace.memberCount, members.some((item) => item.email === member.email) ? workspace.memberCount : workspace.memberCount + 1) } : workspace)); }} />}
        <div className="workspace-member-list">{members.map((member) => { const canEditRole = Boolean(activeWorkspace && (activeWorkspace.role === "OWNER" || activeWorkspace.role === "ADMIN") && member.role !== "OWNER" && member.email !== currentUserEmail && (activeWorkspace.role === "OWNER" || member.role !== "ADMIN")); const canRemove = canEditRole; return <div className="workspace-member" key={member.email}><span className="avatar">{initials(member.displayName)}</span><div><strong>{member.displayName}</strong><small>{member.email}</small></div><div className="member-actions">{canEditRole && activeWorkspace ? <select className="member-role-select" aria-label={`User level for ${member.displayName || member.email}`} value={member.role} disabled={updatingMember === member.email} onChange={(event) => void updateMemberRole(member, event.target.value as ProjectRole)}>{editableRoleOptions(activeWorkspace.role).map((role) => <option key={role} value={role}>{roleDetails[role].label}</option>)}</select> : <span className="member-role">{roleDetails[member.role].label}</span>}{canRemove && <button type="button" className="danger-link" disabled={removingMember === member.email || updatingMember === member.email} onClick={() => void removeMember(member)}>{removingMember === member.email ? "Removing…" : "Remove"}</button>}</div></div>; })}</div>
      </section>
    </div>
    <section className="workspace-security-note"><b>Company data separation</b><p>Projects and uploaded blueprints are tied to a single workspace. Membership and permissions are checked on the server before project data or files are returned.</p></section>
    {showCreate && <CreateWorkspaceModal onClose={() => setShowCreate(false)} onCreated={(workspace) => { setWorkspaces((current) => [workspace, ...current]); setActiveWorkspaceId(workspace.id); setShowCreate(false); }} />}
  </div>;
}

function WorkspaceLogoForm({ workspace, onChanged }: { workspace: Workspace; onChanged: (logoUrl: string | null) => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [inputKey, setInputKey] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const canManage = workspace.role === "OWNER" || workspace.role === "ADMIN";

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file || saving) return;
    setSaving(true); setError("");
    try {
      const prepared = await prepareCompanyLogo(file);
      const body = new FormData(); body.set("logo", prepared.blob, prepared.name);
      const response = await fetch(`/api/workspaces/${workspace.id}/logo`, { method: "PUT", body });
      const payload = await response.json().catch(() => ({})) as { error?: string; logoUrl?: string };
      if (!response.ok) throw new Error(payload.error || (response.status === 413 ? "That photo is too large to upload. Try a smaller image." : "The company logo could not be uploaded."));
      if (!payload.logoUrl) throw new Error("The company logo was stored but its preview could not be loaded.");
      onChanged(payload.logoUrl); setFile(null); setInputKey((value) => value + 1);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The company logo could not be uploaded."); }
    finally { setSaving(false); }
  }

  async function remove() {
    if (saving || !workspace.logoUrl || !confirm("Remove this company logo from future blueprint prints?")) return;
    setSaving(true); setError("");
    try {
      const response = await fetch(`/api/workspaces/${workspace.id}/logo`, { method: "DELETE" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "The company logo could not be removed.");
      onChanged(null); setFile(null); setInputKey((value) => value + 1);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The company logo could not be removed."); }
    finally { setSaving(false); }
  }

  return <form className="workspace-branding" onSubmit={upload}>
    <div className="workspace-logo-preview"><Image src={workspace.logoUrl || "/brand/lowvolt-studio-app-icon.png"} alt={workspace.logoUrl ? `${workspace.name} logo` : "Default LowVolt Studio logo"} width={72} height={72} unoptimized /></div>
    <div className="workspace-logo-copy"><strong>Company print logo</strong><p>{workspace.logoUrl ? "This logo appears automatically on this company’s blueprint title blocks and downloaded PDFs." : "Upload a logo or company image for blueprint title blocks and downloaded PDFs."}</p><small>Most image formats accepted · large photos are resized automatically</small>{file && <b className="workspace-logo-file">Selected: {file.name} · {formatFileSize(file.size)}</b>}{error && <em role="alert">{error}</em>}</div>
    {canManage && <div className="workspace-logo-actions"><label className={`action-button workspace-logo-picker ${saving ? "disabled" : ""}`} aria-disabled={saving}><span>{workspace.logoUrl ? "Choose replacement" : "Choose logo or photo"}</span><input key={inputKey} aria-label="Choose company logo" type="file" accept="image/*,.heic,.heif" disabled={saving} onChange={(event) => { const selected = event.target.files?.[0] || null; setError(validateCompanyLogoSelection(selected)); setFile(selected); }} /></label>{file && !error && <button className="action-button" disabled={saving}>{saving ? "Preparing & saving…" : "Upload selected logo"}</button>}{workspace.logoUrl && <button className="danger-link" type="button" disabled={saving} onClick={() => void remove()}>Remove logo</button>}</div>}
  </form>;
}

const MAX_SOURCE_LOGO_BYTES = 40 * 1024 * 1024;
const MAX_STORED_LOGO_BYTES = 15 * 1024 * 1024;
const DIRECT_LOGO_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);

function validateCompanyLogoSelection(file: File | null) {
  if (!file) return "";
  if (file.size > MAX_SOURCE_LOGO_BYTES) return "Choose an image smaller than 40 MB.";
  if (file.type && !file.type.startsWith("image/")) return "Choose an image file for the company logo.";
  return "";
}

async function prepareCompanyLogo(file: File): Promise<{ blob: Blob; name: string }> {
  const selectionError = validateCompanyLogoSelection(file);
  if (selectionError) throw new Error(selectionError);
  const normalizedType = file.type === "image/jpg" || file.type === "image/pjpeg" ? "image/jpeg" : file.type;
  if (DIRECT_LOGO_TYPES.has(normalizedType) && file.size <= MAX_STORED_LOGO_BYTES) return { blob: file, name: safeLogoFileName(file.name, normalizedType) };

  const decoded = await decodeCompanyLogo(file);
  try {
    const maxDimension = 2400;
    const scale = Math.min(1, maxDimension / Math.max(decoded.image.naturalWidth, decoded.image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(decoded.image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(decoded.image.naturalHeight * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("This browser could not prepare the company image.");
    context.imageSmoothingEnabled = true; context.imageSmoothingQuality = "high";
    context.drawImage(decoded.image, 0, 0, canvas.width, canvas.height);
    const blob = await canvasBlob(canvas, "image/webp", .9) || await canvasBlob(canvas, "image/jpeg", .9);
    if (!blob) throw new Error("This browser could not convert the company image. Save it as a JPG or PNG and try again.");
    if (blob.size > MAX_STORED_LOGO_BYTES) throw new Error("The converted image is still too large. Try a smaller photo.");
    return { blob, name: safeLogoFileName(file.name, blob.type) };
  } finally { URL.revokeObjectURL(decoded.url); }
}

function decodeCompanyLogo(file: File) {
  return new Promise<{ image: HTMLImageElement; url: string }>((resolve, reject) => {
    const url = URL.createObjectURL(file), image = new window.Image();
    image.onload = () => resolve({ image, url });
    image.onerror = () => { URL.revokeObjectURL(url); reject(new Error("This image format cannot be opened by your browser. Save it as a JPG or PNG and try again.")); };
    image.src = url;
  });
}

function canvasBlob(canvas: HTMLCanvasElement, type: string, quality: number) {
  return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
}

function safeLogoFileName(value: string, mimeType: string) {
  const base = value.replace(/\.[^.]+$/, "").replace(/[^a-zA-Z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80) || "company-logo";
  const extension = mimeType === "image/png" ? "png" : mimeType === "image/webp" ? "webp" : "jpg";
  return `${base}.${extension}`;
}

function formatFileSize(bytes: number) { return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`; }

function InviteMemberForm({ workspaceId, currentRole, onAdded }: { workspaceId: string; currentRole: ProjectRole; onAdded: (member: Member) => void }) {
  const [saving, setSaving] = useState(false); const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setError("");
    const form = event.currentTarget, body = Object.fromEntries(new FormData(form));
    try {
      const response = await fetch(`/api/workspaces/${workspaceId}/members`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "The workspace member could not be added.");
      onAdded(payload.member); form.reset();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The workspace member could not be added."); }
    finally { setSaving(false); }
  }
  return <form className="workspace-invite" onSubmit={submit}><div><label htmlFor="workspace-email">Add member by email</label><input id="workspace-email" name="email" type="email" required placeholder="designer@company.com" /></div><div><label htmlFor="workspace-role">Workspace role</label><select id="workspace-role" name="role" defaultValue="VIEWER">{currentRole === "OWNER" && <option value="ADMIN">Admin</option>}<option value="DESIGNER">Designer</option><option value="TECHNICIAN">Technician</option><option value="VIEWER">Viewer</option></select></div><button className="action-button" disabled={saving}>{saving ? "Adding…" : "Add member"}</button>{error && <p>{error}</p>}<small>Their access activates when they create an account using this exact email address.</small></form>;
}

function CreateWorkspaceModal({ onClose, onCreated }: { onClose: () => void; onCreated: (workspace: Workspace) => void }) {
  const [saving, setSaving] = useState(false); const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setError("");
    try {
      const response = await fetch("/api/workspaces", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(Object.fromEntries(new FormData(event.currentTarget))) });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "The company workspace could not be created.");
      onCreated(payload.workspace);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The company workspace could not be created."); setSaving(false); }
  }
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><form className="modal" onSubmit={submit}><div className="modal-head"><div><p className="page-kicker">Independent company account</p><h2>Create a workspace</h2></div><button className="icon-button" type="button" onClick={onClose} aria-label="Close">×</button></div><div className="form-grid"><div className="form-field full"><label htmlFor="workspace-name">Company or workspace name *</label><input id="workspace-name" name="name" required autoFocus maxLength={90} placeholder="Example Security Integrators" /><small>This name identifies an isolated customer workspace inside LowVolt Studio.</small></div></div>{error && <div className="error-banner" style={{ margin: "0 24px" }}>{error}</div>}<div className="modal-actions"><button className="action-button secondary" type="button" onClick={onClose}>Cancel</button><button className="action-button" disabled={saving}>{saving ? "Creating…" : "Create workspace"}</button></div></form></div>;
}

function initials(value: string) { return value.split(/\s+|@/).slice(0, 2).map((part) => part[0]).join("").toUpperCase(); }
function editableRoleOptions(currentRole: ProjectRole): ProjectRole[] { return currentRole === "OWNER" ? ["ADMIN", "DESIGNER", "TECHNICIAN", "VIEWER"] : ["DESIGNER", "TECHNICIAN", "VIEWER"]; }
