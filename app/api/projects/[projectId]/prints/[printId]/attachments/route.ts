import { apiError, getProjectRole, requireApiUser } from "@/app/lib/api";
import { canEditSystemInfo } from "@/app/lib/access";
import { documentFileType, MAX_NOTE_DOCUMENT_BYTES } from "@/app/lib/note-attachments";
type Context = { params: Promise<{ projectId: string; printId: string }> };
export const dynamic = "force-dynamic";
export async function GET(_request: Request, context: Context) {
  try {
    const auth = await requireApiUser();
    if (!auth) return Response.json({ error: "Sign in is required." }, { status: 401 });
    const { projectId, printId } = await context.params;
    if (!await getProjectRole(auth.db, projectId, auth.user.email)) return Response.json({ error: "Project access is required." }, { status: 403 });
    const rows = await auth.bindings.DB.prepare(`SELECT id, file_name AS fileName, mime_type AS mimeType, size, uploaded_by AS uploadedBy, created_at AS createdAt FROM note_attachments WHERE project_id = ? AND print_id = ? ORDER BY created_at DESC, id`).bind(projectId, printId).all();
    return Response.json({ attachments: rows.results });
  } catch (error) { return apiError(error); }
}
export async function POST(request: Request, context: Context) {
  try {
    const auth = await requireApiUser();
    if (!auth) return Response.json({ error: "Sign in is required." }, { status: 401 });
    const { projectId, printId } = await context.params;
    const role = await getProjectRole(auth.db, projectId, auth.user.email);
    if (!role || !canEditSystemInfo(role)) return Response.json({ error: "Technician access is required to add documents." }, { status: 403 });
    const print = await auth.bindings.DB.prepare("SELECT id FROM prints WHERE id = ? AND project_id = ?").bind(printId, projectId).first();
    if (!print) return Response.json({ error: "Print not found." }, { status: 404 });
    if (Number(request.headers.get("content-length")) > MAX_NOTE_DOCUMENT_BYTES + 1024 * 1024) return Response.json({ error: "Documents must be 25 MB or smaller." }, { status: 413 });
    const form = await request.formData();
    const file = form.get("document");
    if (!(file instanceof File)) return Response.json({ error: "Choose a document to upload." }, { status: 400 });
    const fileName = file.name.replace(/[\u0000-\u001f\u007f/\\]/g, "_").trim();
    const mimeType = documentFileType(fileName);
    if (!mimeType || !fileName || fileName.length > 180) return Response.json({ error: "Choose a PDF, Word, Excel, PowerPoint, text, or image file with a name under 180 characters." }, { status: 400 });
    if (!file.size || file.size > MAX_NOTE_DOCUMENT_BYTES) return Response.json({ error: "Documents must contain data and be 25 MB or smaller." }, { status: 400 });
    const attachment = { id: crypto.randomUUID(), fileName, mimeType, size: file.size, uploadedBy: auth.user.email, createdAt: Date.now() };
    const key = `projects/${projectId}/prints/${printId}/notes/${attachment.id}`;
    await auth.bindings.BUCKET.put(key, await file.arrayBuffer(), { httpMetadata: { contentType: mimeType } });
    try {
      await auth.bindings.DB.prepare("INSERT INTO note_attachments (id, project_id, print_id, file_name, mime_type, storage_key, size, uploaded_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)").bind(attachment.id, projectId, printId, fileName, mimeType, key, attachment.size, attachment.uploadedBy, attachment.createdAt).run();
    } catch (error) { await auth.bindings.BUCKET.delete(key); throw error; }
    return Response.json({ attachment }, { status: 201 });
  } catch (error) { return apiError(error); }
}
