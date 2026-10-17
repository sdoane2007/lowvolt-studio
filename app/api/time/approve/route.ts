import { and, eq, inArray } from "drizzle-orm";
import { timeEntries } from "@/db/schema";
import { apiError, requireApiUser } from "@/app/lib/api";
import { timeScopes } from "@/app/lib/time-server";

export const dynamic = "force-dynamic";

/** Approves (`approve: true`) or unapproves entries. Office roles only, and only in their own workspaces. */
export async function POST(request: Request) {
  try {
    const auth = await requireApiUser();
    if (!auth) return Response.json({ error: "Sign in is required." }, { status: 401 });
    const payload = await request.json() as { ids?: unknown; approve?: unknown };
    const ids = Array.isArray(payload.ids) ? payload.ids.filter((id): id is string => typeof id === "string").slice(0, 500) : [];
    if (!ids.length) return Response.json({ error: "Choose the time to approve." }, { status: 400 });
    const scopes = await timeScopes(auth.db, auth.user.email);
    if (!scopes.office.length) return Response.json({ error: "Owner, Admin, or Designer access is required to approve time." }, { status: 403 });
    const approve = payload.approve !== false;
    const now = Date.now();
    const updated = await auth.db.update(timeEntries)
      .set(approve ? { status: "APPROVED", approvedBy: auth.user.email, approvedAt: now, updatedAt: now } : { status: "PENDING", approvedBy: null, approvedAt: null, updatedAt: now })
      .where(and(inArray(timeEntries.id, ids), inArray(timeEntries.organizationId, scopes.office), eq(timeEntries.status, approve ? "PENDING" : "APPROVED")))
      .returning({ id: timeEntries.id });
    return Response.json({ changed: updated.length });
  } catch (error) { return apiError(error); }
}
