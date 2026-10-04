import { and, eq } from "drizzle-orm";
import { printPhotos, prints } from "@/db/schema";
import { apiError, getProjectRole, requireApiUser } from "@/app/lib/api";
import { canManagePrintPhotos } from "@/app/lib/access";

type RouteContext = { params: Promise<{ projectId: string; printId: string; photoId: string }> };

export const dynamic = "force-dynamic";

export async function PATCH(request: Request, context: RouteContext) {
  try {
    const auth = await requireApiUser();
    if (!auth) return Response.json({ error: "Sign in is required." }, { status: 401 });
    const { projectId, printId, photoId } = await context.params;
    const role = await getProjectRole(auth.db, projectId, auth.user.email);
    if (!role || !canManagePrintPhotos(role)) return Response.json({ error: "Technician access is required to update photos." }, { status: 403 });
    const payload = await request.json() as Record<string, unknown>;
    const changes: Partial<typeof printPhotos.$inferInsert> = { updatedAt: Date.now() };
    if (payload.title !== undefined) {
      if (typeof payload.title !== "string" || !payload.title.trim()) return Response.json({ error: "Enter a photo title." }, { status: 400 });
      changes.title = payload.title.trim().slice(0, 100);
    }
    if (payload.x !== undefined || payload.y !== undefined) {
      if (!Number.isFinite(payload.x) || !Number.isFinite(payload.y) || Math.abs(Number(payload.x)) > 100_000 || Math.abs(Number(payload.y)) > 100_000) return Response.json({ error: "The photo location is invalid." }, { status: 400 });
      changes.x = Number(payload.x); changes.y = Number(payload.y);
    }
    if (payload.targetDeviceId !== undefined) {
      if (payload.targetDeviceId !== null && (typeof payload.targetDeviceId !== "string" || !payload.targetDeviceId || payload.targetDeviceId.length > 100)) return Response.json({ error: "The selected device is invalid." }, { status: 400 });
      if (typeof payload.targetDeviceId === "string") {
        const [print] = await auth.db.select({ layoutJson: prints.layoutJson }).from(prints).where(and(eq(prints.projectId, projectId), eq(prints.id, printId))).limit(1);
        if (!print || !layoutHasPlacement(print.layoutJson, payload.targetDeviceId)) return Response.json({ error: "The selected device is no longer on this print." }, { status: 400 });
      }
      changes.targetDeviceId = payload.targetDeviceId as string | null;
    }
    if (Object.keys(changes).length === 1) return Response.json({ error: "Nothing to update." }, { status: 400 });
    const rows = await auth.db.update(printPhotos).set(changes).where(and(eq(printPhotos.id, photoId), eq(printPhotos.projectId, projectId), eq(printPhotos.printId, printId))).returning();
    const photo = rows[0];
    if (!photo) return Response.json({ error: "Photo not found." }, { status: 404 });
    return Response.json({ photo: publicPhoto(projectId, printId, photo) });
  } catch (error) { return apiError(error); }
}

export async function DELETE(_request: Request, context: RouteContext) {
  try {
    const auth = await requireApiUser();
    if (!auth) return Response.json({ error: "Sign in is required." }, { status: 401 });
    const { projectId, printId, photoId } = await context.params;
    const role = await getProjectRole(auth.db, projectId, auth.user.email);
    if (!role || !canManagePrintPhotos(role)) return Response.json({ error: "Technician access is required to remove photos." }, { status: 403 });
    const rows = await auth.db.delete(printPhotos).where(and(eq(printPhotos.id, photoId), eq(printPhotos.projectId, projectId), eq(printPhotos.printId, printId))).returning({ storageKey: printPhotos.storageKey });
    const photo = rows[0];
    if (!photo) return Response.json({ error: "Photo not found." }, { status: 404 });
    await auth.bindings.BUCKET.delete(photo.storageKey);
    return Response.json({ ok: true });
  } catch (error) { return apiError(error); }
}

function publicPhoto(projectId: string, printId: string, photo: typeof printPhotos.$inferSelect) {
  return { pageNumber: photo.pageNumber, id: photo.id, printId: photo.printId, projectId: photo.projectId, title: photo.title, fileName: photo.fileName, mimeType: photo.mimeType, size: photo.size, targetDeviceId: photo.targetDeviceId, x: photo.x, y: photo.y, uploadedBy: photo.uploadedBy, createdAt: photo.createdAt, updatedAt: photo.updatedAt, url: `/api/projects/${projectId}/prints/${printId}/photos/${photo.id}/file?v=${photo.updatedAt}` };
}

function layoutHasPlacement(layoutJson: string | null, placementId: string) {
  try {
    const parsed: unknown = JSON.parse(layoutJson || "[]");
    const placements = Array.isArray(parsed) ? parsed : (parsed && typeof parsed === "object" && Array.isArray((parsed as Record<string, unknown>).placements) ? (parsed as Record<string, unknown>).placements as unknown[] : []);
    return placements.some((value) => !!value && typeof value === "object" && (value as Record<string, unknown>).id === placementId);
  } catch { return false; }
}
