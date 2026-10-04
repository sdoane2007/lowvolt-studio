import { and, eq } from "drizzle-orm";
import { printPhotos, prints } from "@/db/schema";
import { apiError, getProjectRole, requireApiUser } from "@/app/lib/api";
import { canManagePrintPhotos } from "@/app/lib/access";

type RouteContext = { params: Promise<{ projectId: string; printId: string }> };

const MAX_PHOTO_BYTES = 20 * 1024 * 1024;
const ALLOWED_PHOTO_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);

export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: RouteContext) {
  try {
    const auth = await requireApiUser();
    if (!auth) return Response.json({ error: "Sign in is required." }, { status: 401 });
    const { projectId, printId } = await context.params;
    const role = await getProjectRole(auth.db, projectId, auth.user.email);
    if (!role) return Response.json({ error: "Project access is required." }, { status: 403 });
    const rows = await auth.db.select().from(printPhotos).where(and(eq(printPhotos.projectId, projectId), eq(printPhotos.printId, printId)));
    return Response.json({ photos: rows.map((photo) => publicPhoto(projectId, printId, photo)) });
  } catch (error) { return apiError(error); }
}

export async function POST(request: Request, context: RouteContext) {
  try {
    const auth = await requireApiUser();
    if (!auth) return Response.json({ error: "Sign in is required." }, { status: 401 });
    const { projectId, printId } = await context.params;
    const role = await getProjectRole(auth.db, projectId, auth.user.email);
    if (!role || !canManagePrintPhotos(role)) return Response.json({ error: "Technician access is required to add photos." }, { status: 403 });
    const [print] = await auth.db.select({ id: prints.id, layoutJson: prints.layoutJson }).from(prints).where(and(eq(prints.projectId, projectId), eq(prints.id, printId))).limit(1);
    if (!print) return Response.json({ error: "Print not found." }, { status: 404 });

    const form = await request.formData();
    const pageNumber = Number(form.get("pageNumber") || 1);
    if (!Number.isInteger(pageNumber) || pageNumber < 1 || pageNumber > 10000) return Response.json({ error: "Invalid print page." }, { status: 400 });
    const file = form.get("photo");
    if (!(file instanceof File)) return Response.json({ error: "Choose or take a photo." }, { status: 400 });
    const mimeType = normalizeMimeType(file.type);
    if (!ALLOWED_PHOTO_TYPES.has(mimeType)) return Response.json({ error: "Upload a PNG, JPG, or WebP photo." }, { status: 400 });
    if (!file.size || file.size > MAX_PHOTO_BYTES) return Response.json({ error: "Photos must be 20 MB or smaller." }, { status: 400 });
    const targetDeviceId = cleanOptionalText(form.get("targetDeviceId"), 100);
    if (targetDeviceId && !layoutHasPlacement(print.layoutJson, targetDeviceId)) return Response.json({ error: "The selected device is no longer on this print." }, { status: 400 });
    const x = finiteCoordinate(form.get("x"));
    const y = finiteCoordinate(form.get("y"));
    if (x === null || y === null) return Response.json({ error: "Choose a valid photo location." }, { status: 400 });

    const bytes = await file.arrayBuffer();
    if (!hasValidImageSignature(new Uint8Array(bytes), mimeType)) return Response.json({ error: "That file does not appear to be a valid image." }, { status: 400 });
    const id = crypto.randomUUID();
    const extension = mimeType === "image/png" ? "png" : mimeType === "image/webp" ? "webp" : "jpg";
    const storageKey = `projects/${projectId}/prints/${printId}/photos/${id}.${extension}`;
    const now = Date.now();
    const title = cleanText(form.get("title"), 100) || file.name.replace(/\.[^.]+$/, "").slice(0, 100) || "Site photo";
    const photo = { pageNumber, id, printId, projectId, title, fileName: file.name.slice(0, 180), storageKey, mimeType, size: file.size, targetDeviceId, x, y, uploadedBy: auth.user.email, createdAt: now, updatedAt: now };
    await auth.bindings.BUCKET.put(storageKey, bytes, { httpMetadata: { contentType: mimeType }, customMetadata: { projectId, printId, uploadedBy: auth.user.email } });
    try { await auth.db.insert(printPhotos).values(photo); }
    catch (error) { await auth.bindings.BUCKET.delete(storageKey); throw error; }
    return Response.json({ photo: publicPhoto(projectId, printId, photo) }, { status: 201 });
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

function cleanText(value: FormDataEntryValue | null, max: number) { return typeof value === "string" ? value.trim().slice(0, max) : ""; }
function cleanOptionalText(value: FormDataEntryValue | null, max: number) { const text = cleanText(value, max); return text || null; }
function finiteCoordinate(value: FormDataEntryValue | null) { const number = typeof value === "string" ? Number(value) : Number.NaN; return Number.isFinite(number) && Math.abs(number) <= 100_000 ? number : null; }
function normalizeMimeType(value: string) { const mimeType = value.trim().toLowerCase(); return mimeType === "image/jpg" || mimeType === "image/pjpeg" ? "image/jpeg" : mimeType; }
function hasValidImageSignature(bytes: Uint8Array, mimeType: string) {
  if (mimeType === "image/png") return bytes.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((value, index) => bytes[index] === value);
  if (mimeType === "image/jpeg") return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  return bytes.length >= 12 && String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP";
}
