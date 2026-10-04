import { and, eq } from "drizzle-orm";
import { printPhotos } from "@/db/schema";
import { apiError, getProjectRole, requireApiUser } from "@/app/lib/api";
import { attachmentDisposition } from "@/app/lib/note-attachments";

type RouteContext = { params: Promise<{ projectId: string; printId: string; photoId: string }> };

export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: RouteContext) {
  try {
    const auth = await requireApiUser();
    if (!auth) return Response.json({ error: "Sign in is required." }, { status: 401 });
    const { projectId, printId, photoId } = await context.params;
    const role = await getProjectRole(auth.db, projectId, auth.user.email);
    if (!role) return Response.json({ error: "Project access is required." }, { status: 403 });
    const [photo] = await auth.db.select({ storageKey: printPhotos.storageKey, mimeType: printPhotos.mimeType, size: printPhotos.size, fileName: printPhotos.fileName }).from(printPhotos).where(and(eq(printPhotos.id, photoId), eq(printPhotos.projectId, projectId), eq(printPhotos.printId, printId))).limit(1);
    if (!photo) return Response.json({ error: "Photo not found." }, { status: 404 });
    const object = await auth.bindings.BUCKET.get(photo.storageKey);
    if (!object) return Response.json({ error: "Stored photo not found." }, { status: 404 });
    return new Response(object.body, { headers: { "content-type": photo.mimeType, "content-length": String(photo.size), "content-disposition": attachmentDisposition(photo.fileName, true), "cache-control": "private, max-age=300", "x-content-type-options": "nosniff" } });
  } catch (error) { return apiError(error); }
}
