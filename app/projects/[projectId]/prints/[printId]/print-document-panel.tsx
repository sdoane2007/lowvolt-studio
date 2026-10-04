"use client";

import { useEffect, useRef, useState } from "react";
import { NoteAttachments } from "./note-attachments";

export type PrintDocument = { title: string; content: string; updatedAt: number; updatedBy: string };
export type PrintDocumentKind = "scopeOfWork" | "systemInfo";

type PrintContext = { name: string; projectName: string; siteName: string; address: string; companyName: string };
type DocumentDetails = { label: string; description: string; defaultTitle: string; template: string; editorAccess: string };

const PRINT_DOCUMENTS: Record<PrintDocumentKind, DocumentDetails> = {
  scopeOfWork: {
    label: "Scope of Work",
    description: "Define the work, deliverables, exclusions, and coordination requirements for this print.",
    defaultTitle: "Scope of Work",
    template: "PRINT OVERVIEW\n\n\nWORK INCLUDED\n\n\nDELIVERABLES\n\n\nEXCLUSIONS\n\n\nSCHEDULE & COORDINATION\n\n\nACCEPTANCE\n",
    editorAccess: "Owner, Admin, or Designer",
  },
  systemInfo: {
    label: "System Information & Notes",
    description: "Keep sheet-specific system details, equipment locations, configuration information, and field notes together.",
    defaultTitle: "System Information & Notes",
    template: "PRINT NOTES\n\n\nSYSTEM OVERVIEW\n\n\nHEAD-END & EQUIPMENT LOCATIONS\n\n\nNETWORK, POWER & PATHWAYS\n\n\nPROGRAMMING & CONFIGURATION\n\n\nOPEN ITEMS\n\n\nFIELD NOTES\n",
    editorAccess: "Owner, Admin, Designer, or Technician",
  },
};

export function PrintDocumentPanel({ projectId, printId, kind, document, printContext, canEdit, onSave }: { projectId: string; printId: string; kind: PrintDocumentKind; document: PrintDocument | null; printContext: PrintContext; canEdit: boolean; onSave: (kind: PrintDocumentKind, document: Pick<PrintDocument, "title" | "content">) => Promise<PrintDocument> }) {
  const details = PRINT_DOCUMENTS[kind];
  const [draft, setDraft] = useState<PrintDocument | null>(document);
  const [saveState, setSaveState] = useState(document ? "Saved" : "Not created");
  const [error, setError] = useState("");
  const [creating, setCreating] = useState(false);
  const [exporting, setExporting] = useState(false);
  const draftRef = useRef<PrintDocument | null>(document);
  const saveTimer = useRef<number | null>(null);
  const saveRevision = useRef(0);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (saveTimer.current !== null) window.clearTimeout(saveTimer.current);
    };
  }, []);

  async function persist(next: PrintDocument) {
    if (!next.title.trim()) { if (mounted.current) { setSaveState("Title required"); setError("Enter a document title before saving."); } return; }
    const revision = ++saveRevision.current;
    if (mounted.current) { setSaveState("Saving…"); setError(""); }
    try {
      const saved = await onSave(kind, { title: next.title, content: next.content });
      if (revision === saveRevision.current) {
        draftRef.current = { ...draftRef.current!, updatedAt: saved.updatedAt, updatedBy: saved.updatedBy };
        if (mounted.current) { setDraft(draftRef.current); setSaveState("Saved"); }
      }
    } catch (cause) {
      if (revision === saveRevision.current && mounted.current) { setSaveState("Save failed"); setError(cause instanceof Error ? cause.message : "The print document could not be saved."); }
    } finally { if (mounted.current) setCreating(false); }
  }

  function updateDraft(changes: Partial<Pick<PrintDocument, "title" | "content">>) {
    if (!draftRef.current || !canEdit) return;
    const next = { ...draftRef.current, ...changes };
    draftRef.current = next; setDraft(next); setSaveState("Saving…"); setError("");
    if (saveTimer.current !== null) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => { saveTimer.current = null; void persist(next); }, 850);
  }

  function saveNow() {
    if (!draftRef.current || !canEdit) return;
    if (saveTimer.current !== null) { window.clearTimeout(saveTimer.current); saveTimer.current = null; }
    void persist(draftRef.current);
  }

  function createDocument() {
    if (!canEdit || creating) return;
    const next: PrintDocument = { title: details.defaultTitle, content: details.template, updatedAt: 0, updatedBy: "" };
    draftRef.current = next; setDraft(next); setCreating(true); void persist(next);
  }

  async function downloadPdf() {
    if (!draft || exporting) return;
    setExporting(true); setError("");
    try { await downloadPrintDocumentPdf(draft, details.label, printContext); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "The document PDF could not be created."); }
    finally { setExporting(false); }
  }

  return <section className="panel project-document-panel print-document-panel" onKeyDown={(event) => { if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") { event.preventDefault(); saveNow(); } }}>
    <div className="panel-head document-panel-head"><div><h2>{details.label}</h2><p>{details.description}</p></div>{draft && <div className="document-actions"><span className={`document-save-state ${saveState === "Save failed" || saveState === "Title required" ? "failed" : ""}`}>{saveState === "Saved" ? "✓ " : ""}{saveState}</span><button type="button" className="action-button secondary" onClick={() => void downloadPdf()} disabled={exporting}>{exporting ? "Preparing PDF…" : "↓ Download PDF"}</button>{canEdit && <button type="button" className="action-button" onClick={saveNow} disabled={!draft.title.trim()}>Save document</button>}</div>}</div>
    {!draft ? <div className="document-empty"><div className="document-empty-icon">DOC</div><div><h3>No {details.label.toLowerCase()} for this print</h3><p>Create a print-specific document for everyone who can access this drawing.</p></div>{canEdit ? <button type="button" className="action-button" onClick={createDocument} disabled={creating}>{creating ? "Creating…" : `＋ Create ${details.label}`}</button> : <span>{details.editorAccess} access is required to create this document.</span>}</div> : <div className="project-document-workspace">
      <aside className="document-project-card"><p className="page-kicker">Print document</p><h3>{printContext.name}</h3><dl><div><dt>Project</dt><dd>{printContext.projectName}</dd></div><div><dt>Site</dt><dd>{printContext.siteName || "Not specified"}</dd></div><div><dt>Address</dt><dd>{printContext.address || "Not specified"}</dd></div><div><dt>Company</dt><dd>{printContext.companyName || "Not specified"}</dd></div></dl><small>{draft.updatedAt ? `Updated ${new Date(draft.updatedAt).toLocaleString()}${draft.updatedBy ? ` by ${draft.updatedBy}` : ""}` : "New document"}</small></aside>
      <article className="document-paper">
        {canEdit ? <><label className="document-title-field"><span>Document title</span><input value={draft.title} maxLength={120} onChange={(event) => updateDraft({ title: event.target.value })} onBlur={saveNow} /></label><label className="document-body-field"><span>Document content</span><textarea value={draft.content} maxLength={100000} onChange={(event) => updateDraft({ content: event.target.value })} onBlur={saveNow} spellCheck /></label><div className="document-character-count">{draft.content.length.toLocaleString()} / 100,000 characters · Changes save automatically</div></> : <><h3>{draft.title}</h3><div className="document-readonly">{draft.content || "No content has been added."}</div></>}
      </article>
    </div>}
    {kind === "systemInfo" && <NoteAttachments key={printId} projectId={projectId} printId={printId} canEdit={canEdit} />}
    {error && <div className="error-banner document-error">{error}</div>}
  </section>;
}

async function downloadPrintDocumentPdf(document: PrintDocument, label: string, printContext: PrintContext) {
  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF({ orientation: "portrait", unit: "pt", format: "letter", compress: true });
  const pageWidth = pdf.internal.pageSize.getWidth(), pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 54, contentWidth = pageWidth - margin * 2;
  let y = 0;
  const drawHeader = (continued = false) => {
    pdf.setFillColor(10, 49, 83); pdf.rect(0, 0, pageWidth, continued ? 54 : 92, "F");
    pdf.setTextColor(255, 255, 255); pdf.setFont("helvetica", "bold"); pdf.setFontSize(continued ? 12 : 10); pdf.text(continued ? document.title : "LOWVOLT STUDIO", margin, continued ? 34 : 29);
    if (!continued) { pdf.setFontSize(22); pdf.text(document.title, margin, 58); pdf.setFont("helvetica", "normal"); pdf.setFontSize(9); pdf.text(`${printContext.projectName} · ${printContext.name}${printContext.siteName ? ` · ${printContext.siteName}` : ""}`, margin, 76); }
    pdf.setTextColor(33, 48, 61); y = continued ? 78 : 124;
  };
  const newPage = () => { pdf.addPage(); drawHeader(true); };
  drawHeader();
  for (const paragraph of (document.content || "").split("\n")) {
    if (!paragraph.trim()) { y += 11; if (y > pageHeight - 62) newPage(); continue; }
    const isHeading = paragraph === paragraph.toUpperCase() && paragraph.length <= 80;
    pdf.setFont("helvetica", isHeading ? "bold" : "normal"); pdf.setFontSize(isHeading ? 10 : 10.5); pdf.setTextColor(isHeading ? 8 : 42, isHeading ? 100 : 56, isHeading ? 167 : 70);
    const lines = pdf.splitTextToSize(paragraph, contentWidth) as string[];
    const lineHeight = isHeading ? 15 : 14;
    if (y + lines.length * lineHeight > pageHeight - 62) newPage();
    pdf.text(lines, margin, y, { lineHeightFactor: 1.3 }); y += lines.length * lineHeight + (isHeading ? 5 : 3);
  }
  const pages = pdf.getNumberOfPages();
  for (let page = 1; page <= pages; page += 1) { pdf.setPage(page); pdf.setDrawColor(218, 227, 235); pdf.line(margin, pageHeight - 36, pageWidth - margin, pageHeight - 36); pdf.setFont("helvetica", "normal"); pdf.setFontSize(8); pdf.setTextColor(103, 120, 135); pdf.text(`${label} · ${printContext.name}`, margin, pageHeight - 21); pdf.text(`Page ${page} of ${pages}`, pageWidth - margin, pageHeight - 21, { align: "right" }); }
  pdf.setProperties({ title: document.title, subject: `${label} for ${printContext.name}` });
  const fileName = `${printContext.projectName}-${printContext.name}-${document.title}`.replace(/[^a-z0-9_-]+/gi, "-").replace(/^-+|-+$/g, "") || "lowvolt-print-document";
  pdf.save(`${fileName}.pdf`);
}
