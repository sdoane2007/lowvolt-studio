import { apiError, getProjectRole, requireApiUser, UserError } from "@/app/lib/api";
import { canEdit } from "@/app/lib/access";

type Context = { params: Promise<{ projectId: string; printId: string }> };
type StoredFile = { id: string; storage_key: string; file_name: string };

export async function POST(request: Request, context: Context) {
  const auth = await requireApiUser();
  if (!auth) return Response.json({ error: "Sign in is required." }, { status: 401 });
  const copiedKeys: string[] = [];
  let committed = false;
  try {
    const { projectId, printId } = await context.params;
    const role = await getProjectRole(auth.db, projectId, auth.user.email);
    if (!role || !canEdit(role)) return Response.json({ error: "Designer access is required to duplicate prints." }, { status: 403 });
    const { DB, BUCKET } = auth.bindings;
    const source = await DB.prepare("SELECT id, storage_key, file_name, name, size FROM prints WHERE id = ? AND project_id = ?").bind(printId, projectId).first<StoredFile & { name: string; size: number }>();
    if (!source) return Response.json({ error: "Print not found." }, { status: 404 });
    const payload = await request.json() as { name?: unknown };
    if (typeof payload.name !== "string" || !payload.name.trim() || payload.name.trim().length > 120) return Response.json({ error: "Enter a print name of 1–120 characters." }, { status: 400 });
    const name = payload.name.trim(), id = crypto.randomUUID(), now = Date.now();
    const photos = await DB.prepare("SELECT id, storage_key, file_name FROM print_photos WHERE print_id = ? AND project_id = ?").bind(printId, projectId).all<StoredFile>();
    const attachments = await DB.prepare("SELECT id, storage_key, file_name FROM note_attachments WHERE print_id = ? AND project_id = ?").bind(printId, projectId).all<StoredFile>();
    async function copyFile(file: StoredFile, key: string) {
      const object = await BUCKET.get(file.storage_key);
      if (!object) throw new UserError("A source file is unavailable. The print was not duplicated.", 409);
      copiedKeys.push(key);
      await BUCKET.put(key, object.body, { httpMetadata: object.httpMetadata, customMetadata: object.customMetadata });
      return key;
    }
    let key: string;
    if (source.storage_key.startsWith("chunked:")) {
      const prefix = source.storage_key.slice("chunked:".length);
      const listed = await BUCKET.list({ prefix, limit: 1000 });
      const segments = [...listed.objects].sort((a, b) => a.key.localeCompare(b.key));
      if (listed.truncated || !segments.length || segments.reduce((total, part) => total + part.size, 0) !== source.size) {
        throw new UserError("The original print has missing segments. The print was not duplicated.", 409);
      }
      const copyPrefix = `projects/${projectId}/prints/${id}/chunks/`;
      for (const [index, segment] of segments.entries()) {
        await copyFile({ ...source, storage_key: segment.key }, `${copyPrefix}${String(index).padStart(5, "0")}`);
      }
      key = `chunked:${copyPrefix}`;
    } else {
      key = await copyFile(source, `projects/${projectId}/prints/${id}/blueprint`);
    }
    // Layout IDs are scoped to a print. Keeping them preserves door memberships and photo links.
    const statements = [DB.prepare(`INSERT INTO prints (id, project_id, name, file_name, storage_key, mime_type, size, uploaded_by, setup_json, layout_json, scope_of_work_json, system_info_json, quoted_hours, created_at)
      SELECT ?, project_id, ?, file_name, ?, mime_type, size, ?, setup_json, layout_json, scope_of_work_json, system_info_json, quoted_hours, ? FROM prints WHERE id = ? AND project_id = ?`)
      .bind(id, name, key, auth.user.email, now, printId, projectId)];
    for (const photo of photos.results) {
      const photoId = crypto.randomUUID();
      const photoKey = await copyFile(photo, `projects/${projectId}/prints/${id}/photos/${photoId}`);
      statements.push(DB.prepare(`INSERT INTO print_photos (id, print_id, project_id, title, file_name, storage_key, mime_type, size, target_device_id, x, y, uploaded_by, created_at, updated_at, page_number)
        SELECT ?, ?, project_id, title, file_name, ?, mime_type, size, target_device_id, x, y, ?, ?, ?, page_number FROM print_photos WHERE id = ? AND print_id = ? AND project_id = ?`)
        .bind(photoId, id, photoKey, auth.user.email, now, now, photo.id, printId, projectId));
    }
    for (const attachment of attachments.results) {
      const attachmentId = crypto.randomUUID();
      const attachmentKey = await copyFile(attachment, `projects/${projectId}/prints/${id}/notes/${attachmentId}`);
      statements.push(DB.prepare(`INSERT INTO note_attachments (id, project_id, print_id, file_name, mime_type, storage_key, size, uploaded_by, created_at)
        SELECT ?, project_id, ?, file_name, mime_type, ?, size, ?, ? FROM note_attachments WHERE id = ? AND print_id = ? AND project_id = ?`)
        .bind(attachmentId, id, attachmentKey, auth.user.email, now, attachment.id, printId, projectId));
    }
    statements.push(DB.prepare("UPDATE projects SET updated_at = ? WHERE id = ?").bind(now, projectId));
    await DB.batch(statements);
    committed = true;
    return Response.json({ print: { id, name } }, { status: 201 });
  } catch (error) {
    if (!committed) await Promise.allSettled(copiedKeys.map(key => auth.bindings.BUCKET.delete(key)));
    return apiError(error);
  }
}
