import { and, eq } from "drizzle-orm";
import { timeEntries } from "@/db/schema";
import { apiError, requireApiUser } from "@/app/lib/api";
import { cleanEntryTimes, cleanNote, cleanPayType } from "@/app/lib/time-tracking";
import { entriesWhere, timeScopes } from "@/app/lib/time-server";

type RouteContext = { params: Promise<{ entryId: string }> };

export const dynamic = "force-dynamic";

/** Who may change an entry: its owner while it is pending, or the office at any time it is pending. Approved time is locked. */
async function editable(auth: NonNullable<Awaited<ReturnType<typeof requireApiUser>>>, entryId: string) {
  const [entry] = await auth.db.select({ id: timeEntries.id, organizationId: timeEntries.organizationId, userEmail: timeEntries.userEmail, status: timeEntries.status, startedAt: timeEntries.startedAt, endedAt: timeEntries.endedAt }).from(timeEntries).where(eq(timeEntries.id, entryId)).limit(1);
  if (!entry) return { error: Response.json({ error: "Time entry not found." }, { status: 404 }) };
  const scopes = await timeScopes(auth.db, auth.user.email);
  const office = scopes.office.includes(entry.organizationId);
  if (entry.userEmail !== auth.user.email && !office) return { error: Response.json({ error: "Time entry not found." }, { status: 404 }) };
  if (entry.status === "APPROVED") return { error: Response.json({ error: office ? "This time is approved. Unapprove it first to change it." : "This time is approved and locked. Ask the office to change it." }, { status: 409 }) };
  return { entry, office };
}

/** Changes the start, end, note, pay type, or (office) billable flag of a pending entry. */
export async function PATCH(request: Request, context: RouteContext) {
  try {
    const auth = await requireApiUser();
    if (!auth) return Response.json({ error: "Sign in is required." }, { status: 401 });
    const { entryId } = await context.params;
    const found = await editable(auth, entryId);
    if ("error" in found) return found.error;
    const payload = await request.json() as Record<string, unknown>;
    const changes: Partial<typeof timeEntries.$inferInsert> = { updatedAt: Date.now() };
    if ("startedAt" in payload || "endedAt" in payload) {
      const times = cleanEntryTimes({ startedAt: payload.startedAt ?? found.entry.startedAt, endedAt: payload.endedAt ?? found.entry.endedAt });
      if ("error" in times) return Response.json({ error: times.error }, { status: 400 });
      Object.assign(changes, times);
    }
    if ("note" in payload) changes.note = cleanNote(payload.note);
    if ("payType" in payload) changes.payType = cleanPayType(payload.payType);
    if ("billable" in payload && typeof payload.billable === "boolean" && found.office) changes.billable = payload.billable;
    await auth.db.update(timeEntries).set(changes).where(and(eq(timeEntries.id, entryId), eq(timeEntries.status, "PENDING")));
    const [entry] = await entriesWhere(auth.db, eq(timeEntries.id, entryId));
    return Response.json({ entry });
  } catch (error) { return apiError(error); }
}

export async function DELETE(_request: Request, context: RouteContext) {
  try {
    const auth = await requireApiUser();
    if (!auth) return Response.json({ error: "Sign in is required." }, { status: 401 });
    const { entryId } = await context.params;
    const found = await editable(auth, entryId);
    if ("error" in found) return found.error;
    await auth.db.delete(timeEntries).where(and(eq(timeEntries.id, entryId), eq(timeEntries.status, "PENDING")));
    return Response.json({ ok: true });
  } catch (error) { return apiError(error); }
}
