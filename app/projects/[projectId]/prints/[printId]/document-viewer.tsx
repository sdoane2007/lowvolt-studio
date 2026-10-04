"use client";
import { useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import type { NoteAttachment } from "@/app/lib/note-attachments";

type Preview = { kind: "text"; text: string } | { kind: "html"; html: string } | { kind: "image"; url: string } | { kind: "sheets"; sheets: { name: string; rows: string[][]; truncated: boolean }[] } | { kind: "slides"; slides: string[][] } | { kind: "unsupported" };

export function DocumentViewer({ item, url, onClose }: { item: NoteAttachment; url: string; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState(100);
  const [sheet, setSheet] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    dialog.current?.showModal();
    return () => { previous?.focus(); };
  }, []);
  useEffect(() => {
    const controller = new AbortController(); let objectUrl = ""; let pdfTask: { destroy: () => Promise<void> } | null = null;
    const active = () => !controller.signal.aborted;
    (async () => {
      const response = await fetch(url, { signal: controller.signal });
      if (!response.ok) { const body = await response.json().catch(() => ({})); throw new Error(body.error || "This document could not be opened."); }
      const bytes = await response.arrayBuffer();
      if (!active()) return;
      const extension = item.fileName.split(".").pop()?.toLowerCase();
      if (extension === "pdf") {
        const pdfjs = await import("pdfjs-dist");
        if (!active()) return;
        pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
        const task = pdfjs.getDocument({ data: bytes, isEvalSupported: false }); pdfTask = task;
        const document = await task.promise;
        if (active()) setPdf(document);
      } else if (["png", "jpg", "jpeg", "webp"].includes(extension || "")) {
        objectUrl = URL.createObjectURL(new Blob([bytes], { type: item.mimeType }));
        setPreview({ kind: "image", url: objectUrl });
      } else if (extension === "docx") {
        const [mammoth, purifier] = await Promise.all([import("mammoth"), import("dompurify")]);
        const converted = await mammoth.convertToHtml({ arrayBuffer: bytes });
        const html = purifier.default.sanitize(converted.value, { FORBID_TAGS: ["script", "style", "iframe", "object", "embed", "form", "input", "button", "link", "meta", "a"], FORBID_ATTR: ["srcset", "style"] });
        // Only embedded images may be shown. Never load links or remote document assets.
        const parsed = new DOMParser().parseFromString(html, "text/html");
        parsed.querySelectorAll("img").forEach(image => { if (!/^data:image\/(png|jpeg|gif|webp);base64,/i.test(image.getAttribute("src") || "")) image.remove(); });
        if (active()) setPreview({ kind: "html", html: parsed.body.innerHTML });
      } else if (extension === "xlsx") {
        const Excel = await import("exceljs");
        const workbook = new Excel.default.Workbook();
        await workbook.xlsx.load(bytes);
        const sheets = workbook.worksheets.map(worksheet => {
          const rows: string[][] = [];
          const rowCount = Math.min(worksheet.rowCount, 2000), columnCount = Math.min(worksheet.columnCount, 100);
          for (let row = 1; row <= rowCount; row++) rows.push(Array.from({ length: columnCount }, (_, column) => worksheet.getCell(row, column + 1).text));
          return { name: worksheet.name, rows, truncated: worksheet.rowCount > 2000 || worksheet.columnCount > 100 };
        });
        if (active()) setPreview({ kind: "sheets", sheets });
      } else if (extension === "pptx") {
        const Zip = (await import("jszip")).default;
        const archive = await Zip.loadAsync(bytes);
        const names = Object.keys(archive.files).filter(name => /^ppt\/slides\/slide\d+\.xml$/.test(name)).sort((a, b) => Number(a.match(/slide(\d+)/)?.[1]) - Number(b.match(/slide(\d+)/)?.[1]));
        const slides: string[][] = [];
        for (const name of names.slice(0, 300)) {
          const xml = new DOMParser().parseFromString(await archive.files[name].async("string"), "application/xml");
          slides.push(Array.from(xml.getElementsByTagNameNS("http://schemas.openxmlformats.org/drawingml/2006/main", "p")).map(p => Array.from(p.getElementsByTagNameNS("http://schemas.openxmlformats.org/drawingml/2006/main", "t")).map(t => t.textContent || "").join("")));
        }
        if (active()) setPreview({ kind: "slides", slides });
      } else if (extension === "txt" || extension === "csv") {
        const text = new TextDecoder().decode(bytes);
        setPreview({ kind: "text", text });
      } else setPreview({ kind: "unsupported" });
    })().catch(cause => { if (active()) setError(cause instanceof Error ? cause.message : "Preview unavailable. You can still download the file."); })
      .finally(() => { if (active()) setLoading(false); });
    return () => { controller.abort(); if (objectUrl) URL.revokeObjectURL(objectUrl); void pdfTask?.destroy(); };
  }, [url, item.fileName, item.mimeType]);
  useEffect(() => {
    if (!pdf) return;
    let cancelled = false; let renderTask: { cancel: () => void } | undefined;
    (async () => {
      const pdfPage = await pdf.getPage(page);
      if (cancelled || !canvas.current) return;
      const viewport = pdfPage.getViewport({ scale: zoom / 100 * 1.5 });
      const element = canvas.current;
      element.width = viewport.width; element.height = viewport.height;
      const context = element.getContext("2d");
      if (!context) throw new Error("PDF rendering is unavailable.");
      const task = pdfPage.render({ canvas: element, canvasContext: context, viewport }); renderTask = task;
      await task.promise;
    })().catch(cause => { if (!cancelled) setError(cause instanceof Error ? cause.message : "This PDF page could not be displayed."); });
    return () => { cancelled = true; renderTask?.cancel(); };
  }, [pdf, page, zoom]);
  return <dialog ref={dialog} className="note-document-viewer" aria-labelledby="note-viewer-title" onCancel={event => { event.preventDefault(); onClose(); }}>
    <header className="note-viewer-header"><h2 id="note-viewer-title">{item.fileName}</h2><div><a className="action-button secondary" href={url} download={item.fileName}>Download original</a><button type="button" className="action-button" onClick={onClose} autoFocus>Close</button></div></header>
    {pdf && <div className="note-viewer-controls"><button className="action-button secondary" disabled={page === 1} onClick={() => setPage(value => value - 1)}>Previous</button><span>Page {page} of {pdf.numPages}</span><button className="action-button secondary" disabled={page === pdf.numPages} onClick={() => setPage(value => value + 1)}>Next</button><label>Zoom <select value={zoom} onChange={event => setZoom(Number(event.target.value))}>{[50,75,100,125,150,200].map(value => <option key={value} value={value}>{value}%</option>)}</select></label></div>}
    {preview?.kind === "sheets" && <div className="note-viewer-controls"><label>Worksheet <select value={sheet} onChange={event => setSheet(Number(event.target.value))}>{preview.sheets.map((value, index) => <option value={index} key={index}>{value.name}</option>)}</select></label>{preview.sheets[sheet]?.truncated && <span>Showing the first 2,000 rows and 100 columns. Download for the complete worksheet.</span>}</div>}
    <div className="note-viewer-body">
      {loading && <p role="status">Opening document…</p>}
      {error && <p role="alert">{error} Download the original if the preview is unavailable.</p>}
      {pdf && <canvas ref={canvas} className="note-pdf-canvas" aria-label={`PDF page ${page}`} />}
      {preview?.kind === "image" && <img className="note-preview-image" src={preview.url} alt={item.fileName} />}
      {preview?.kind === "text" && <pre className="note-text-preview">{preview.text}</pre>}
      {preview?.kind === "html" && <><p className="note-preview-hint">Reading preview. Download the original to preserve exact Word pagination and formatting.</p><iframe className="note-word-preview" title={`${item.fileName} reading preview`} sandbox="" srcDoc={`<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'"><meta name="viewport" content="width=device-width, initial-scale=1"><style>body{font:16px/1.6 Arial,sans-serif;color:#182b3b;margin:24px;overflow-wrap:anywhere}table{border-collapse:collapse;max-width:100%}td,th{border:1px solid #cdd6de;padding:8px}img{max-width:100%;height:auto}h1,h2,h3{line-height:1.3}</style></head><body>${preview.html}</body></html>`} /></>}
      {preview?.kind === "sheets" && <table className="note-sheet-preview"><tbody>{preview.sheets[sheet]?.rows.map((row, index) => <tr key={index}><th scope="row">{index + 1}</th>{row.map((cell, column) => <td key={column}>{cell}</td>)}</tr>)}</tbody></table>}
      {preview?.kind === "slides" && <><p className="note-preview-hint">Slide text preview, up to 300 slides. Download the original for slide layouts, pictures, and animations.</p>{preview.slides.map((slide, index) => <article className="note-slide-preview" key={index}><h3>Slide {index + 1}</h3>{slide.length ? slide.map((text, line) => <p key={line}>{text}</p>) : <p>No text on this slide.</p>}</article>)}</>}
      {preview?.kind === "unsupported" && <p>This older document format cannot be previewed here. Download it, or upload a PDF, DOCX, XLSX, or PPTX copy to view it in Notes.</p>}
    </div>
  </dialog>;
}
