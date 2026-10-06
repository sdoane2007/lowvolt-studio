import { apiError, getProjectRole, requireApiUser } from "@/app/lib/api";
import { canEditSystemInfo } from "@/app/lib/access";
import { attachmentDisposition } from "@/app/lib/note-attachments";
type Context = { params: Promise<{ projectId: string; printId: string; attachmentId: string }> };
export const dynamic = "force-dynamic";
async function access(context: Context, write: boolean) {
  const auth = await requireApiUser();
  if (!auth) return { error: Response.json({ error: "Sign in is required." }, { status: 401 }) };
  const { projectId, printId, attachmentId } = await context.params;
  const role = await getProjectRole(auth.db, projectId, auth.user.email);
  if (!role || (write && !canEditSystemInfo(role))) return { error: Response.json({ error: "You do not have access to this document." }, { status: 403 }) };
  const row = await auth.bindings.DB.prepare("SELECT storage_key, file_name, mime_type, size FROM note_attachments WHERE id = ? AND project_id = ? AND print_id = ?").bind(attachmentId, projectId, printId).first<{ storage_key: string; file_name: string; mime_type: string; size: number }>();
  if (!row) return { error: Response.json({ error: "Document not found." }, { status: 404 }) };
  return { auth, row, projectId, printId, attachmentId };
}
export async function GET(request: Request, context: Context) {
  try {
    const result = await access(context, false);
    if (result.error) return result.error;
    const { auth, row } = result;
    const object = await auth.bindings.BUCKET.get(row.storage_key);
    if (!object) return Response.json({ error: "Stored document not found." }, { status: 404 });
    const inline = row.mime_type === "application/pdf" && new URL(request.url).searchParams.get("view") === "1";
    return new Response(object.body, { headers: { "Content-Type": row.mime_type, "Content-Length": String(row.size), "Content-Disposition": attachmentDisposition(row.file_name, inline), "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "sandbox" } });
  } catch (error) { return apiError(error); }
}
export async function DELETE(_request: Request, context: Context) {
  try {
    const result = await access(context, true);
    if (result.error) return result.error;
    const { auth, row, projectId, printId, attachmentId } = result;
    // Remove the database row first so a failure never leaves a listed document with no file.
    await auth.bindings.DB.prepare("DELETE FROM note_attachments WHERE id = ? AND project_id = ? AND print_id = ?").bind(attachmentId, projectId, printId).run();
    await auth.bindings.BUCKET.delete(row.storage_key);
    return Response.json({ ok: true });
  } catch (error) { return apiError(error); }
}
