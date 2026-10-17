import { eq } from "drizzle-orm";
import { timeEntries } from "@/db/schema";
import { apiError, requireApiUser } from "@/app/lib/api";
import { budgetStatus } from "@/app/lib/time-tracking";
import { entriesWhere, installBudget, resolveJob } from "@/app/lib/time-server";

export const dynamic = "force-dynamic";

/** All time on one job (`?projectId=` for an install, `?ticketId=` for a service call), with hours used against the install's budget. */
export async function GET(request: Request) {
  try {
    const auth = await requireApiUser();
    if (!auth) return Response.json({ error: "Sign in is required." }, { status: 401 });
    const params = new URL(request.url).searchParams;
    const projectId = params.get("projectId"), ticketId = params.get("ticketId");
    const job = await resolveJob(auth.db, auth.user.email, projectId ? { jobType: "INSTALL", projectId } : { jobType: "SERVICE", ticketId });
    if ("error" in job) return Response.json({ error: job.error }, { status: 403 });
    const entries = await entriesWhere(auth.db, job.projectId ? eq(timeEntries.projectId, job.projectId) : eq(timeEntries.ticketId, job.ticketId!));
    const minutes = entries.reduce((sum, entry) => sum + entry.minutes, 0);
    const budget = job.projectId ? await installBudget(auth.db, job.projectId) : { hours: null, source: null };
    return Response.json({ entries: entries.reverse(), currentUserEmail: auth.user.email, office: job.office, budget: { ...budgetStatus(minutes, budget.hours), source: budget.source } });
  } catch (error) { return apiError(error); }
}
