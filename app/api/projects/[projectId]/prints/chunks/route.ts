import { apiError, getProjectRole, requireApiUser } from "@/app/lib/api";
import { canEdit } from "@/app/lib/access";
import { MAX_PRINT_SIZE, PRINT_CHUNK_SIZE, printChunkKey } from "@/app/lib/print-upload";

type RouteContext = { params: Promise<{ projectId: string }> };

const allowedTypes = new Set(["application/pdf", "image/png", "image/jpeg", "image/webp"]);

export async function POST(request: Request, context: RouteContext) {
  try {
    const auth = await requireEditor(context);
    if (auth instanceof Response) return auth;
    const payload = (await request.json()) as Record<string, unknown>;
    const fileName = cleanText(payload.fileName, 180);
    const mimeType = cleanText(payload.mimeType, 80);
    const size = Number(payload.size);
    if (!fileName || !allowedTypes.has(mimeType)) return Response.json({ error: "Choose a PDF, PNG, JPG, or WebP blueprint." }, { status: 400 });
    if (!Number.isFinite(size) || size < 1 || size > MAX_PRINT_SIZE) return Response.json({ error: "Prints must be 50 MB or smaller." }, { status: 400 });

    return Response.json({ uploadId: crypto.randomUUID(), chunkSize: PRINT_CHUNK_SIZE });
  } catch (error) { return apiError(error); }
}

export async function PUT(request: Request, context: RouteContext) {
  try {
    const auth = await requireEditor(context);
    if (auth instanceof Response) return auth;
    const { projectId } = await context.params;
    const url = new URL(request.url);
    const uploadId = url.searchParams.get("uploadId") ?? "";
    const partNumber = Number(url.searchParams.get("partNumber"));
    const contentLength = Number(request.headers.get("content-length") ?? 0);
    if (!/^[0-9a-f-]{36}$/i.test(uploadId) || !Number.isInteger(partNumber) || partNumber < 0 || partNumber > 999) return Response.json({ error: "The upload session is invalid." }, { status: 400 });
    if (!request.body || contentLength < 1 || contentLength > PRINT_CHUNK_SIZE) return Response.json({ error: "This upload part is invalid." }, { status: 400 });

    const storageKey = printChunkKey(projectId, uploadId, partNumber);
    await auth.bindings.BUCKET.put(storageKey, request.body, {
      httpMetadata: { contentType: "application/octet-stream" },
      customMetadata: { projectId, uploadedBy: auth.user.email, uploadId, partNumber: String(partNumber) },
    });
    return Response.json({ partNumber, size: contentLength });
  } catch (error) { return apiError(error); }
}

async function requireEditor(context: RouteContext) {
  const auth = await requireApiUser();
  if (!auth) return Response.json({ error: "Sign in is required." }, { status: 401 });
  const { projectId } = await context.params;
  const role = await getProjectRole(auth.db, projectId, auth.user.email);
  if (!role || !canEdit(role)) return Response.json({ error: "Only owners and designers can upload prints." }, { status: 403 });
  return auth;
}

function cleanText(value: unknown, max: number) { return typeof value === "string" ? value.trim().slice(0, max) : ""; }
