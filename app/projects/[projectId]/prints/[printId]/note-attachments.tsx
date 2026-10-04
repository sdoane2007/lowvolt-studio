"use client";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
const DocumentViewer = lazy(() => import("./document-viewer").then(module => ({ default: module.DocumentViewer })));
import { documentFileType, MAX_NOTE_DOCUMENT_BYTES, NOTE_DOCUMENT_ACCEPT, type NoteAttachment } from "@/app/lib/note-attachments";

export function NoteAttachments({ projectId, printId, canEdit }: { projectId: string; printId: string; canEdit: boolean }) {
  const [viewing, setViewing] = useState<NoteAttachment | null>(null);
  const [items, setItems] = useState<NoteAttachment[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [reload, setReload] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const endpoint = `/api/projects/${encodeURIComponent(projectId)}/prints/${encodeURIComponent(printId)}/attachments`;
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError("");
    fetch(endpoint, { signal: controller.signal }).then(async response => {
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Documents could not be loaded.");
      setItems(data.attachments);
    }).catch(cause => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Documents could not be loaded."); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [endpoint, reload]);
  async function upload(files: File[]) {
    if (!canEdit || busy || !files.length) return;
    setError(""); setNotice("");
    const failures: string[] = []; let added = 0;
    for (const file of files) {
      setBusy(`Uploading ${file.name}…`);
      if (!documentFileType(file.name) || !file.size || file.size > MAX_NOTE_DOCUMENT_BYTES) { failures.push(`${file.name}: use a supported file between 1 byte and 25 MB.`); continue; }
      try {
        const form = new FormData(); form.append("document", file);
        const response = await fetch(endpoint, { method: "POST", body: form });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Upload failed.");
        setItems(previous => [data.attachment, ...previous]); added += 1;
      } catch (cause) { failures.push(`${file.name}: ${cause instanceof Error ? cause.message : "Upload failed. Please try again."}`); }
    }
    setBusy(""); setError(failures.join(" "));
    if (added) setNotice(`${added} document${added === 1 ? "" : "s"} added.`);
    if (input.current) input.current.value = "";
  }
  async function remove(item: NoteAttachment) {
    if (!canEdit || busy || !window.confirm(`Remove “${item.fileName}” from this print’s notes?`)) return;
    setBusy("Removing document…"); setError(""); setNotice("");
    try {
      const response = await fetch(`${endpoint}/${item.id}`, { method: "DELETE" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "The document could not be removed.");
      setItems(previous => previous.filter(value => value.id !== item.id)); setNotice("Document removed.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The document could not be removed."); }
    finally { setBusy(""); }
  }
  return <section className="note-attachments" aria-label="Documents attached to notes" aria-busy={loading || !!busy}>
    <div className="note-attachments-head"><div><h3>Attached documents</h3><p>PDF, Word, Excel, PowerPoint, text, and images · Up to 25 MB each</p></div>
      {canEdit && <><input ref={input} type="file" accept={NOTE_DOCUMENT_ACCEPT} multiple hidden onChange={event => void upload(Array.from(event.target.files || []))} /><button type="button" className="action-button secondary" disabled={loading || !!busy} onClick={() => input.current?.click()}>＋ Add documents</button></>}
    </div>
    {loading ? <p role="status">Loading documents…</p> : !items.length && !error ? <p>No documents attached to this print’s notes.</p> : null}
    {!!items.length && <ul className="note-attachment-list">{items.map(item => <li key={item.id}>
      <div className="note-attachment-info"><strong>{item.fileName}</strong><small>{item.size < 1024 * 1024 ? `${Math.ceil(item.size / 1024)} KB` : `${(item.size / 1024 / 1024).toFixed(1)} MB`} · {new Date(item.createdAt).toLocaleDateString()} · {item.uploadedBy}</small></div>
      <div className="note-attachment-actions"><button type="button" className="action-button secondary" onClick={() => setViewing(item)}>View</button><a className="action-button secondary" href={`${endpoint}/${item.id}`} download={item.fileName}>Download</a>{canEdit && <button type="button" className="action-button secondary" disabled={!!busy} aria-label={`Remove ${item.fileName}`} onClick={() => void remove(item)}>Remove</button>}</div>
    </li>)}</ul>}
    {viewing && <Suspense fallback={<p role="status">Opening viewer…</p>}><DocumentViewer key={viewing.id} item={viewing} url={`${endpoint}/${viewing.id}`} onClose={() => setViewing(null)} /></Suspense>}
    {(busy || notice) && <p role="status">{busy || notice}</p>}
    {error && <div className="error-banner" role="alert">{error} <button type="button" className="action-button secondary" disabled={!!busy} onClick={() => setReload(value => value + 1)}>Refresh documents</button></div>}
  </section>;
}
