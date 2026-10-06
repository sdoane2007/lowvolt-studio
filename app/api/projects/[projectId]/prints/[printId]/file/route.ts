import { and, eq } from "drizzle-orm";
import { prints } from "@/db/schema";
import { apiError, getProjectRole, requireApiUser } from "@/app/lib/api";
import { attachmentDisposition } from "@/app/lib/note-attachments";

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

    const bucket = auth.bindings.BUCKET;
    let body: BodyInit;
    if (print.storageKey.startsWith("chunked:")) {
      const prefix = print.storageKey.slice("chunked:".length);
      const listed = await bucket.list({ prefix, limit: 1000 });
      const objects = [...listed.objects].sort((left, right) => left.key.localeCompare(right.key));
      const storedSize = objects.reduce((total, item) => total + item.size, 0);
      if (listed.truncated || !objects.length || storedSize !== print.size) {
        return Response.json({ error: "This print's stored file is incomplete." }, { status: 500 });
      }
      // Stream one segment at a time instead of loading the whole print into memory.
      const keys = objects.map((item) => item.key);
      let index = 0;
      body = new ReadableStream<Uint8Array>({
        async pull(controller) {
          if (index >= keys.length) { controller.close(); return; }
          const object = await bucket.get(keys[index++]);
          if (!object) { controller.error(new Error("A stored print segment is missing.")); return; }
          controller.enqueue(new Uint8Array(await object.arrayBuffer()));
        },
      });
    } else {
      const object = await bucket.get(print.storageKey);
      if (!object) return Response.json({ error: "Stored print not found." }, { status: 404 });
      body = object.body;
    }
    const inline = print.mimeType === "application/pdf" || print.mimeType.startsWith("image/");
    return new Response(body, { headers: { "content-type": print.mimeType, "content-length": String(print.size), "content-disposition": attachmentDisposition(print.fileName, inline), "cache-control": "private, no-store", "x-content-type-options": "nosniff" } });
  } catch (error) { return apiError(error); }
}
