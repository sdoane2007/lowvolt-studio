import { and, eq } from "drizzle-orm";
import { organizationMembers, organizations } from "@/db/schema";
import { apiError, requireApiUser } from "@/app/lib/api";
import { canManageMembers, isProjectRole } from "@/app/lib/access";

type RouteContext = { params: Promise<{ workspaceId: string }> };

const MAX_LOGO_BYTES = 15 * 1024 * 1024;
const LOGO_MIME_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);

export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: RouteContext) {
  try {
    const auth = await requireApiUser();
    if (!auth) return Response.json({ error: "Sign in is required." }, { status: 401 });
    const { workspaceId } = await context.params;
    const [membership] = await auth.db.select({ role: organizationMembers.role }).from(organizationMembers).where(and(eq(organizationMembers.organizationId, workspaceId), eq(organizationMembers.userEmail, auth.user.email))).limit(1);
    if (!isProjectRole(membership?.role)) return Response.json({ error: "Workspace logo not found." }, { status: 404 });
    const [workspace] = await auth.db.select({ logoStorageKey: organizations.logoStorageKey, logoMimeType: organizations.logoMimeType }).from(organizations).where(eq(organizations.id, workspaceId)).limit(1);
    if (!workspace?.logoStorageKey || !workspace.logoMimeType) return Response.json({ error: "Workspace logo not found." }, { status: 404 });
    const object = await auth.bindings.BUCKET.get(workspace.logoStorageKey);
    if (!object) return Response.json({ error: "Stored workspace logo not found." }, { status: 404 });
    return new Response(object.body, { headers: { "content-type": workspace.logoMimeType, "cache-control": "private, max-age=3600" } });
  } catch (error) { return apiError(error); }
}

export async function PUT(request: Request, context: RouteContext) {
  try {
    const auth = await requireApiUser();
    if (!auth) return Response.json({ error: "Sign in is required." }, { status: 401 });
    const { workspaceId } = await context.params;
    const [membership] = await auth.db.select({ role: organizationMembers.role }).from(organizationMembers).where(and(eq(organizationMembers.organizationId, workspaceId), eq(organizationMembers.userEmail, auth.user.email))).limit(1);
    if (!isProjectRole(membership?.role) || !canManageMembers(membership.role)) return Response.json({ error: "Owner or Admin access is required to change the company logo." }, { status: 403 });
    const [workspace] = await auth.db.select({ logoStorageKey: organizations.logoStorageKey }).from(organizations).where(eq(organizations.id, workspaceId)).limit(1);
    if (!workspace) return Response.json({ error: "Workspace not found." }, { status: 404 });

    const form = await request.formData();
    const logo = form.get("logo");
    if (!logo || typeof logo === "string") return Response.json({ error: "Choose a company logo or photo." }, { status: 400 });
    const mimeType = normalizeLogoMimeType(logo.type);
    if (!LOGO_MIME_TYPES.has(mimeType)) return Response.json({ error: "This image could not be prepared. Try saving it as a PNG or JPG first." }, { status: 400 });
    if (!logo.size || logo.size > MAX_LOGO_BYTES) return Response.json({ error: "The prepared company logo must be smaller than 15 MB." }, { status: 400 });
    const bytes = await logo.arrayBuffer();
    if (!hasValidImageSignature(new Uint8Array(bytes), mimeType)) return Response.json({ error: "That file does not appear to be a valid image." }, { status: 400 });

    const extension = mimeType === "image/png" ? "png" : mimeType === "image/webp" ? "webp" : "jpg";
    const storageKey = `workspace-logos/${workspaceId}/${crypto.randomUUID()}.${extension}`;
    await auth.bindings.BUCKET.put(storageKey, bytes, { httpMetadata: { contentType: mimeType } });
    const updatedAt = Date.now();
    try {
      await auth.db.update(organizations).set({ logoStorageKey: storageKey, logoMimeType: mimeType, updatedAt }).where(eq(organizations.id, workspaceId));
    } catch (error) {
      await auth.bindings.BUCKET.delete(storageKey);
      throw error;
    }
    if (workspace.logoStorageKey && workspace.logoStorageKey !== storageKey) await auth.bindings.BUCKET.delete(workspace.logoStorageKey);
    return Response.json({ logoUrl: `/api/workspaces/${workspaceId}/logo?v=${updatedAt}` });
  } catch (error) { return apiError(error); }
}

export async function DELETE(_request: Request, context: RouteContext) {
  try {
    const auth = await requireApiUser();
    if (!auth) return Response.json({ error: "Sign in is required." }, { status: 401 });
    const { workspaceId } = await context.params;
    const [membership] = await auth.db.select({ role: organizationMembers.role }).from(organizationMembers).where(and(eq(organizationMembers.organizationId, workspaceId), eq(organizationMembers.userEmail, auth.user.email))).limit(1);
    if (!isProjectRole(membership?.role) || !canManageMembers(membership.role)) return Response.json({ error: "Owner or Admin access is required to remove the company logo." }, { status: 403 });
    const [workspace] = await auth.db.select({ logoStorageKey: organizations.logoStorageKey }).from(organizations).where(eq(organizations.id, workspaceId)).limit(1);
    if (!workspace) return Response.json({ error: "Workspace not found." }, { status: 404 });
    await auth.db.update(organizations).set({ logoStorageKey: null, logoMimeType: null, updatedAt: Date.now() }).where(eq(organizations.id, workspaceId));
    if (workspace.logoStorageKey) await auth.bindings.BUCKET.delete(workspace.logoStorageKey);
    return Response.json({ ok: true, logoUrl: null });
  } catch (error) { return apiError(error); }
}

function hasValidImageSignature(bytes: Uint8Array, mimeType: string) {
  if (mimeType === "image/png") return bytes.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((value, index) => bytes[index] === value);
  if (mimeType === "image/jpeg") return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  return bytes.length >= 12 && String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP";
}

function normalizeLogoMimeType(value: string) {
  const mimeType = value.trim().toLowerCase();
  return mimeType === "image/jpg" || mimeType === "image/pjpeg" ? "image/jpeg" : mimeType;
}
