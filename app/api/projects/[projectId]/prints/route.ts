import { eq } from "drizzle-orm";
import { prints, projects } from "@/db/schema";
import { apiError, getProjectRole, requireApiUser } from "@/app/lib/api";
import { canEdit } from "@/app/lib/access";

type RouteContext = { params: Promise<{ projectId: string }> };
const allowedTypes = new Set(["application/pdf", "image/png", "image/jpeg", "image/webp"]);

export async function POST(request: Request, context: RouteContext) {
  try {
    const auth = await requireApiUser();
    if (!auth) return Response.json({ error: "Sign in is required." }, { status: 401 });
    const { projectId } = await context.params;
    const role = await getProjectRole(auth.db, projectId, auth.user.email);
    if (!role || !canEdit(role)) return Response.json({ error: "Only owners and designers can upload prints." }, { status: 403 });

    const form = await request.formData();
    const file = form.get("file");
    const requestedName = form.get("name");
    if (!(file instanceof File)) return Response.json({ error: "Choose a blueprint file." }, { status: 400 });
    if (!allowedTypes.has(file.type)) return Response.json({ error: "Upload a PDF, PNG, JPG, or WebP print." }, { status: 400 });
    if (file.size > 50 * 1024 * 1024) return Response.json({ error: "Prints must be 50 MB or smaller." }, { status: 400 });

    const id = crypto.randomUUID();
    const storageKey = `projects/${projectId}/prints/${id}/${safeFileName(file.name)}`;
    await auth.bindings.BUCKET.put(storageKey, file.stream(), { httpMetadata: { contentType: file.type }, customMetadata: { projectId, uploadedBy: auth.user.email } });
    const now = Date.now();
    const print = { id, projectId, name: typeof requestedName === "string" && requestedName.trim() ? requestedName.trim().slice(0, 120) : file.name.replace(/\.[^.]+$/, "").slice(0, 120), fileName: file.name.slice(0, 180), storageKey, mimeType: file.type, size: file.size, uploadedBy: auth.user.email, createdAt: now };
    await auth.db.batch([auth.db.insert(prints).values(print), auth.db.update(projects).set({ updatedAt: now }).where(eq(projects.id, projectId))]);
    return Response.json({ print }, { status: 201 });
  } catch (error) { return apiError(error); }
}

function safeFileName(name: string) { return name.replace(/[^a-zA-Z0-9._-]+/g, "-").slice(0, 120) || "print"; }
