"use client";
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { AI_MAX_DOCUMENT_CHARS, AI_MAX_IMAGE_BYTES, type AiDocument, type AiImage } from "./ai-takeoff";

// Reads an uploaded file in the browser so only text (or a resized image) is sent to AI Assist.

export const AI_DOCUMENT_ACCEPT = ".pdf,.docx,.xlsx,.csv,.txt,.png,.jpg,.jpeg,.webp";
export const AI_MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

export async function readDocumentForAi(file: File): Promise<{ document?: AiDocument; image?: AiImage }> {
  if (file.size > AI_MAX_UPLOAD_BYTES) throw new Error(`${file.name} is larger than 25 MB.`);
  const extension = file.name.split(".").pop()?.toLowerCase() || "";
  if (["png", "jpg", "jpeg", "webp"].includes(extension)) return { image: await imageForAi(file, file.name) };
  let text = "";
  if (extension === "pdf") text = await pdfText(await file.arrayBuffer());
  else if (extension === "docx") {
    const mammoth = await import("mammoth");
    text = (await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() })).value;
  } else if (extension === "xlsx") text = await workbookText(await file.arrayBuffer());
  else if (extension === "csv" || extension === "txt") text = await file.text();
  else throw new Error(`${file.name} is not a supported file. Use PDF, Word (.docx), Excel (.xlsx), CSV, text, or an image.`);
  text = text.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  if (!text) throw new Error(extension === "pdf" ? `${file.name} has no readable text. If it is a scan, upload it as an image instead.` : `${file.name} has no readable text.`);
  return { document: { name: file.name, text: text.slice(0, AI_MAX_DOCUMENT_CHARS) } };
}

async function pdfText(bytes: ArrayBuffer) {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
  const pdf = await pdfjs.getDocument({ data: bytes, isEvalSupported: false }).promise;
  try {
    const pages: string[] = [];
    let length = 0;
    for (let number = 1; number <= Math.min(pdf.numPages, 60) && length < AI_MAX_DOCUMENT_CHARS; number++) {
      const page = await pdf.getPage(number);
      const content = await page.getTextContent();
      // Keep table rows on one line: start a new line whenever the text moves down the page.
      let lastY: number | null = null, line = "";
      const lines: string[] = [];
      for (const item of content.items) {
        if (!("str" in item)) continue;
        const y = Math.round(item.transform[5]);
        if (lastY !== null && Math.abs(y - lastY) > 2) { lines.push(line.trim()); line = ""; }
        line += (line && !line.endsWith(" ") ? " " : "") + item.str;
        lastY = y;
      }
      lines.push(line.trim());
      const text = lines.filter(Boolean).join("\n");
      pages.push(`--- Page ${number} ---\n${text}`);
      length += text.length;
    }
    return pages.join("\n\n");
  } finally { await pdf.destroy(); }
}

async function workbookText(bytes: ArrayBuffer) {
  const Excel = await import("exceljs");
  const workbook = new Excel.default.Workbook();
  await workbook.xlsx.load(bytes);
  const sheets: string[] = [];
  let length = 0;
  for (const worksheet of workbook.worksheets) {
    const rows: string[] = [];
    const rowCount = Math.min(worksheet.rowCount, 3000), columnCount = Math.min(worksheet.columnCount, 60);
    for (let row = 1; row <= rowCount && length < AI_MAX_DOCUMENT_CHARS; row++) {
      const cells = Array.from({ length: columnCount }, (_, column) => worksheet.getCell(row, column + 1).text.replace(/[\t\n]+/g, " ").trim());
      if (!cells.some(Boolean)) continue;
      const line = cells.join("\t").replace(/\t+$/, "");
      rows.push(line); length += line.length;
    }
    sheets.push(`--- Sheet: ${worksheet.name} ---\n${rows.join("\n")}`);
  }
  return sheets.join("\n\n");
}

/** Resizes an image (or canvas) to fit the AI service's limits and returns base64 JPEG. */
export async function imageForAi(source: Blob | HTMLCanvasElement, name: string, crop?: { x: number; y: number; w: number; h: number }): Promise<AiImage> {
  const bitmap = source instanceof Blob ? await createImageBitmap(source) : source;
  try {
    const area = crop || { x: 0, y: 0, w: 1, h: 1 };
    const sx = area.x * bitmap.width, sy = area.y * bitmap.height, sw = area.w * bitmap.width, sh = area.h * bitmap.height;
    let scale = Math.min(1, 1800 / Math.max(sw, sh));
    for (let attempt = 0; attempt < 4; attempt++) {
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(sw * scale)); canvas.height = Math.max(1, Math.round(sh * scale));
      const context = canvas.getContext("2d");
      if (!context) throw new Error("The image could not be prepared.");
      context.fillStyle = "white"; context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(bitmap, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
      const data = canvas.toDataURL("image/jpeg", 0.85).split(",")[1] || "";
      if (data.length * 0.75 <= AI_MAX_IMAGE_BYTES) return { name, mediaType: "image/jpeg", data };
      scale *= 0.7;
    }
    throw new Error(`${name} is too large to send.`);
  } finally { if (bitmap instanceof ImageBitmap) bitmap.close(); }
}
