import { apiError, requireApiUser } from "@/app/lib/api";
import { listBackups, runBackup } from "@/app/lib/backup";
import { isPlatformAdmin } from "@/app/lib/platform-admin";

export const dynamic = "force-dynamic";

/** Recent database backups. Platform admins only, because a backup holds every workspace's data. */
export async function GET() {
  try {
    const auth = await requireApiUser();
    if (!auth) return Response.json({ error: "Sign in is required." }, { status: 401 });
    if (!isPlatformAdmin(auth.user.email)) return Response.json({ error: "Not found." }, { status: 404 });
    return Response.json({ backups: await listBackups(auth.bindings.BUCKET) });
  } catch (error) { return apiError(error); }
}

/** Takes a backup right now, for example before a big change. */
export async function POST() {
  try {
    const auth = await requireApiUser();
    if (!auth) return Response.json({ error: "Sign in is required." }, { status: 401 });
    if (!isPlatformAdmin(auth.user.email)) return Response.json({ error: "Not found." }, { status: 404 });
    const backup = await runBackup(auth.bindings.DB, auth.bindings.BUCKET, `manual by ${auth.user.email}`);
    return Response.json({ backup }, { status: 201 });
  } catch (error) { return apiError(error); }
}
