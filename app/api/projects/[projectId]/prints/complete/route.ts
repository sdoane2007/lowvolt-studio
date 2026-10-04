import { eq } from "drizzle-orm";
import { prints, projects } from "@/db/schema";
import { apiError, getProjectRole, requireApiUser } from "@/app/lib/api";
import { canEdit } from "@/app/lib/access";
import { MAX_PRINT_SIZE, printUploadPrefix } from "@/app/lib/print-upload";

type RouteContext = { params: Promise<{ projectId: string }> };
const allowedTypes = new Set(["application/pdf", "image/png", "image/jpeg", "image/webp"]);

export async function POST(request: Request, context: RouteContext) {
  try {
    const auth = await requireApiUser();
    if (!auth) return Response.json({ error: "Sign in is required." }, { status: 401 });
    const { projectId } = await context.params;
    const role = await getProjectRole(auth.db, projectId, auth.user.email);
    if (!role || !canEdit(role)) return Response.json({ error: "Only owners and designers can upload prints." }, { status: 403 });

    const payload = (await request.json()) as Record<string, unknown>;
    const id = cleanText(payload.uploadId, 36);
    const fileName = cleanText(payload.fileName, 180);
    const mimeType = cleanText(payload.mimeType, 80);
    const requestedName = cleanText(payload.name, 120);
    const size = Number(payload.size);
    const chunkCount = Number(payload.chunkCount);
    if (!/^[0-9a-f-]{36}$/i.test(id) || !fileName || !allowedTypes.has(mimeType) || !Number.isFinite(size) || size < 1 || size > MAX_PRINT_SIZE || !Number.isInteger(chunkCount) || chunkCount < 1 || chunkCount > 100) return Response.json({ error: "The upload could not be finalized." }, { status: 400 });

    const prefix = printUploadPrefix(projectId, id);
    const listed = await auth.bindings.BUCKET.list({ prefix, limit: 1000 });
    const uploadedSize = listed.objects.reduce((total: number, object: { size: number }) => total + object.size, 0);
    if (listed.objects.length !== chunkCount || uploadedSize !== size) return Response.json({ error: "One or more upload parts are missing. Please retry the print." }, { status: 409 });

    const now = Date.now();
    const print = { id, projectId, name: requestedName || fileName.replace(/\.[^.]+$/, "").slice(0, 120), fileName, storageKey: `chunked:${prefix}`, mimeType, size, uploadedBy: auth.user.email, createdAt: now };
    await auth.db.batch([auth.db.insert(prints).values(print), auth.db.update(projects).set({ updatedAt: now }).where(eq(projects.id, projectId))]);
    return Response.json({ print }, { status: 201 });
  } catch (error) { return apiError(error); }
}

function cleanText(value: unknown, max: number) { return typeof value === "string" ? value.trim().slice(0, max) : ""; }
