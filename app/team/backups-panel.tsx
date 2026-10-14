"use client";

import { useCallback, useEffect, useState } from "react";

type Backup = { key: string; createdAt: string; size: number; reason: string; tables: number; rows: number };

const sizeLabel = (bytes: number) => bytes > 1_048_576 ? `${(bytes / 1_048_576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
const when = (iso: string) => new Date(iso).toLocaleString([], { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });

/** Database backups for the person who runs LowVolt Studio: last backup, back up now, and downloads. */
export function BackupsPanel() {
  const [backups, setBackups] = useState<Backup[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/admin/backups", { cache: "no-store" });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || "Backups could not be loaded.");
      setBackups(payload.backups); setError("");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Backups could not be loaded."); setBackups([]); }
  }, []);
  useEffect(() => { const task = window.setTimeout(() => void load(), 0); return () => window.clearTimeout(task); }, [load]);

  async function backUpNow() {
    setBusy(true); setError(""); setMessage("");
    try {
      const response = await fetch("/api/admin/backups", { method: "POST" });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || "The backup failed.");
      setMessage(`Backed up ${payload.backup.rows.toLocaleString()} records from ${payload.backup.tables} tables.`);
      await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The backup failed."); }
    finally { setBusy(false); }
  }

  const latest = backups?.[0];
  const stale = latest ? Date.now() - new Date(latest.createdAt).getTime() > 36 * 3_600_000 : false;
  return <section className="panel backups-panel">
    <div className="panel-head"><div><h2>Backups</h2><p>{latest ? `Last backup ${when(latest.createdAt)}` : backups ? "No backups yet." : "Loading…"}{stale ? " · older than a day" : ""}</p></div>
      <button type="button" className="action-button" disabled={busy} onClick={() => void backUpNow()}>{busy ? "Backing up…" : "Back up now"}</button></div>
    {error && <div className="error-banner" role="alert" style={{ margin: "0 20px 14px" }}>{error}</div>}
    {message && <p role="status" className="ticket-message" style={{ margin: "0 20px 14px" }}>{message}</p>}
    {!!backups?.length && <div className="home-list">{backups.slice(0, 10).map((backup) => <a key={backup.key} href={`/api/admin/backups/download?key=${encodeURIComponent(backup.key)}`}>
      <span className="home-list-main"><b>{when(backup.createdAt)}</b><small>{backup.reason.startsWith("manual") ? "Manual" : "Daily"} · {backup.rows.toLocaleString()} records · {sizeLabel(backup.size)}</small></span>
      <span className="home-list-side"><b>↓</b></span>
    </a>)}</div>}
  </section>;
}
