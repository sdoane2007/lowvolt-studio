import { and, eq, gte, inArray, lt, or } from "drizzle-orm";
import { timeEntries } from "@/db/schema";
import { apiError, requireApiUser } from "@/app/lib/api";
import { cleanEntryTimes, cleanNote, cleanPayType } from "@/app/lib/time-tracking";
import { entriesWhere, resolveJob, timeScopes } from "@/app/lib/time-server";

export const dynamic = "force-dynamic";

/**
 * Time entries between `from` and `to` (milliseconds). Technicians see their own; office roles see everyone in their workspaces.
 * `?mine=1` limits anyone to their own entries.
 */
export async function GET(request: Request) {
  try {
    const auth = await requireApiUser();
    if (!auth) return Response.json({ error: "Sign in is required." }, { status: 401 });
    const params = new URL(request.url).searchParams;
    const from = Number(params.get("from")), to = Number(params.get("to"));
    if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from || to - from > 62 * 86_400_000) return Response.json({ error: "Choose a date range of up to two months." }, { status: 400 });
    const scopes = await timeScopes(auth.db, auth.user.email);
    const mine = params.get("mine") === "1" || !scopes.office.length;
    const visible = mine ? eq(timeEntries.userEmail, auth.user.email)
      : or(inArray(timeEntries.organizationId, scopes.office), eq(timeEntries.userEmail, auth.user.email));
    const entries = scopes.member.length ? await entriesWhere(auth.db, and(visible, inArray(timeEntries.organizationId, scopes.member), gte(timeEntries.startedAt, from), lt(timeEntries.startedAt, to))) : [];
    return Response.json({ entries, canApprove: scopes.office.length > 0, currentUserEmail: auth.user.email });
  } catch (error) { return apiError(error); }
}

/** Logs time on an install or service call: `{ jobType, projectId | ticketId, startedAt, endedAt, note, payType }`. Always for the signed-in user. */
export async function POST(request: Request) {
  try {
    const auth = await requireApiUser();
    if (!auth) return Response.json({ error: "Sign in is required." }, { status: 401 });
    const payload = await request.json() as Record<string, unknown>;
    const job = await resolveJob(auth.db, auth.user.email, { jobType: payload.jobType, projectId: payload.projectId, ticketId: payload.ticketId });
    if ("error" in job) return Response.json({ error: job.error }, { status: 403 });
    const times = cleanEntryTimes({ startedAt: payload.startedAt, endedAt: payload.endedAt });
    if ("error" in times) return Response.json({ error: times.error }, { status: 400 });
    const now = Date.now();
    const id = crypto.randomUUID();
    await auth.db.insert(timeEntries).values({
      id, organizationId: job.organizationId, userEmail: auth.user.email, jobType: job.jobType, projectId: job.projectId, ticketId: job.ticketId, customerId: job.customerId,
      ...times, note: cleanNote(payload.note), payType: cleanPayType(payload.payType), billable: typeof payload.billable === "boolean" && job.office ? payload.billable : job.billable,
      status: "PENDING", createdAt: now, updatedAt: now,
    });
    const [entry] = await entriesWhere(auth.db, eq(timeEntries.id, id));
    return Response.json({ entry }, { status: 201 });
  } catch (error) { return apiError(error); }
}
