import { and, eq } from "drizzle-orm";
import { prints } from "@/db/schema";
import { apiError, getProjectRole, requireApiUser } from "@/app/lib/api";

type RouteContext = { params: Promise<{ projectId: string; printId: string }> };

export async function GET(_request: Request, context: RouteContext) {
  try {
    const auth = await requireApiUser();
    if (!auth) return Response.json({ error: "Sign in is required." }, { status: 401 });
    const { projectId, printId } = await context.params;
    const role = await getProjectRole(auth.db, projectId, auth.user.email);
    if (!role) return Response.json({ error: "This print is not shared with you." }, { status: 403 });
    const [print] = await auth.db.select().from(prints).where(and(eq(prints.id, printId), eq(prints.projectId, projectId))).limit(1);
    if (!print) return Response.json({ error: "Print not found." }, { status: 404 });

    let body: BodyInit;
    if (print.storageKey.startsWith("chunked:")) {
      const prefix = print.storageKey.slice("chunked:".length);
      const listed = await auth.bindings.BUCKET.list({ prefix, limit: 1000 });
      const objects = [...listed.objects].sort((left, right) => left.key.localeCompare(right.key));
      const parts: ArrayBuffer[] = [];
      for (const item of objects) {
        const object = await auth.bindings.BUCKET.get(item.key);
        if (!object) return Response.json({ error: "A stored print segment is missing." }, { status: 500 });
        parts.push(await object.arrayBuffer());
      }
      body = new Blob(parts, { type: print.mimeType });
    } else {
      const object = await auth.bindings.BUCKET.get(print.storageKey);
      if (!object) return Response.json({ error: "Stored print not found." }, { status: 404 });
      body = object.body;
    }
    const disposition = print.mimeType === "application/pdf" || print.mimeType.startsWith("image/") ? "inline" : "attachment";
    return new Response(body, { headers: { "content-type": print.mimeType, "content-length": String(print.size), "content-disposition": `${disposition}; filename="${safeFileName(print.fileName)}"`, "cache-control": "private, no-store" } });
  } catch (error) { return apiError(error); }
}

function safeFileName(name: string) { return name.replace(/["\r\n]/g, "-"); }
