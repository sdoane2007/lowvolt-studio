import { apiError, requireApiUser } from "@/app/lib/api";
import { BACKUP_PREFIX } from "@/app/lib/backup";
import { isPlatformAdmin } from "@/app/lib/platform-admin";

export const dynamic = "force-dynamic";

/** Downloads one backup file (`?key=backups/db/…json.gz`). Platform admins only. */
export async function GET(request: Request) {
  try {
    const auth = await requireApiUser();
    if (!auth) return Response.json({ error: "Sign in is required." }, { status: 401 });
    if (!isPlatformAdmin(auth.user.email)) return Response.json({ error: "Not found." }, { status: 404 });
    const key = new URL(request.url).searchParams.get("key") || "";
    // Only backup files can be fetched here, never other stored files.
    if (!key.startsWith(BACKUP_PREFIX) || key.includes("..") || !/^[\w./-]+$/.test(key)) return Response.json({ error: "Backup not found." }, { status: 404 });
    const object = await auth.bindings.BUCKET.get(key);
    if (!object) return Response.json({ error: "Backup not found." }, { status: 404 });
    const name = `lowvolt-studio-${key.slice(BACKUP_PREFIX.length)}`;
    return new Response(object.body, { headers: { "content-type": "application/gzip", "content-length": String(object.size), "content-disposition": `attachment; filename="${name}"`, "cache-control": "no-store" } });
  } catch (error) { return apiError(error); }
}
