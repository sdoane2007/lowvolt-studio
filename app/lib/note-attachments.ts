export const MAX_NOTE_DOCUMENT_BYTES = 25 * 1024 * 1024;
export const DOCUMENT_TYPES: Record<string, string> = {
  pdf: "application/pdf", doc: "application/msword", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint", pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  txt: "text/plain", csv: "text/csv", rtf: "application/rtf",
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp",
};
export const NOTE_DOCUMENT_ACCEPT = Object.keys(DOCUMENT_TYPES).map(extension => `.${extension}`).join(",");
export type NoteAttachment = { id: string; fileName: string; mimeType: string; size: number; uploadedBy: string; createdAt: number };
export function documentFileType(fileName: string) {
  const extension = fileName.split(".").pop()?.toLowerCase() || "";
  return Object.hasOwn(DOCUMENT_TYPES, extension) ? DOCUMENT_TYPES[extension] : null;
}
export function attachmentDisposition(fileName: string, inline = false) {
  const fallback = fileName.replace(/[^a-zA-Z0-9._ -]/g, "_");
  return `${inline ? "inline" : "attachment"}; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(fileName).replace(/['()*]/g, char => `%${char.charCodeAt(0).toString(16)}`)}`;
}
