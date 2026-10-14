import { eq, inArray } from "drizzle-orm";
import type { getDb } from "@/db";
import { installJobs, organizationMembers, projectMembers } from "@/db/schema";
import { cleanInstallStatus, cleanPicked, parseJson, type InstallJob, type InstallSummary } from "./install-jobs";
import { nextDocumentNumber } from "./proposal-server";

type Db = ReturnType<typeof getDb>;
type Row = typeof installJobs.$inferSelect;

export function publicInstallJob(row: Row): InstallJob {
  const techs = parseJson<unknown>(row.techEmailsJson, []);
  return {
    id: row.id, projectId: row.projectId, number: row.number, status: cleanInstallStatus(row.status), scheduledDate: row.scheduledDate,
    techEmails: Array.isArray(techs) ? techs.filter((email): email is string => typeof email === "string") : [],
    picked: cleanPicked(parseJson<unknown>(row.pickedJson, {})), notes: row.notes, proposalRevision: row.proposalRevision,
    createdAt: row.createdAt, updatedAt: row.updatedAt, completedAt: row.completedAt,
  };
}

export async function findInstallJob(db: Db, projectId: string) {
  const [row] = await db.select().from(installJobs).where(eq(installJobs.projectId, projectId)).limit(1);
  return row ? publicInstallJob(row) : null;
}

/** The project's install job, creating it with the next I-number if it does not exist yet. Safe to call twice. */
export async function ensureInstallJob(db: Db, options: { projectId: string; organizationId: string; createdBy: string; proposalRevision?: number | null }) {
  const existing = await findInstallJob(db, options.projectId);
  if (existing) return { job: existing, created: false };
  const now = Date.now();
  const number = await nextDocumentNumber(db, options.organizationId, "I");
  await db.insert(installJobs).values({
    id: crypto.randomUUID(), organizationId: options.organizationId, projectId: options.projectId, number,
    proposalRevision: options.proposalRevision ?? null, createdBy: options.createdBy, createdAt: now, updatedAt: now,
  }).onConflictDoNothing();
  // If someone else created it at the same moment, theirs wins and this number is simply skipped.
  const job = await findInstallJob(db, options.projectId);
  if (!job) throw new Error("The install job could not be created.");
  return { job, created: job.number === number };
}

/** Number, status, date, and crew for each project's install job. Any role on the project may see these. */
export async function installSummaries(db: Db, projectIds: string[]) {
  const summaries = new Map<string, InstallSummary>();
  for (let start = 0; start < projectIds.length; start += 90) {
    const rows = await db.select().from(installJobs).where(inArray(installJobs.projectId, projectIds.slice(start, start + 90)));
    for (const row of rows) {
      const job = publicInstallJob(row);
      summaries.set(row.projectId, { number: job.number, status: job.status, scheduledDate: job.scheduledDate, techEmails: job.techEmails, completedAt: job.completedAt });
    }
  }
  return summaries;
}

/** Everyone who can be assigned to the job: the workspace's members, or the project's own members outside a workspace. */
export async function jobMemberEmails(db: Db, project: { id: string; organizationId: string | null }) {
  const rows = project.organizationId
    ? await db.select({ email: organizationMembers.userEmail }).from(organizationMembers).where(eq(organizationMembers.organizationId, project.organizationId))
    : await db.select({ email: projectMembers.userEmail }).from(projectMembers).where(eq(projectMembers.projectId, project.id));
  return rows.map(row => row.email);
}
