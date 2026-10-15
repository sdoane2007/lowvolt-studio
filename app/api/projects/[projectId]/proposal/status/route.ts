import { and, eq, sql } from "drizzle-orm";
import { projectProposals, projects, proposalRevisions } from "@/db/schema";
import { apiError, getProjectRole, requireApiUser } from "@/app/lib/api";
import { canViewPricing } from "@/app/lib/access";
import { ensureInstallJob } from "@/app/lib/install-server";
import { cleanPricingSnapshot, cleanStatus, isProposalAction, nextStatus, PROPOSAL_STATUS_LABELS, type ProposalAction } from "@/app/lib/proposal-lifecycle";

type RouteContext = { params: Promise<{ projectId: string }> };

export const dynamic = "force-dynamic";

const ACTION_VERBS: Record<ProposalAction, string> = { send: "marked sent", approve: "marked approved", decline: "marked declined", undo: "reopened", revise: "revised" };

/**
 * Moves a proposal through its life: send (freezes pricing and locks it), approve (also creates the install job), decline, undo a decision,
 * or revise (archives the current revision and opens the next one as a draft).
 */
export async function POST(request: Request, context: RouteContext) {
  try {
    const auth = await requireApiUser();
    if (!auth) return Response.json({ error: "Sign in is required." }, { status: 401 });
    const { projectId } = await context.params;
    const role = await getProjectRole(auth.db, projectId, auth.user.email);
    if (!role || !canViewPricing(role)) return Response.json({ error: "Owner, Admin, or Designer access is required to change a proposal's status." }, { status: 403 });
    const payload = await request.json() as { action?: unknown; pricing?: unknown };
    if (!isProposalAction(payload.action)) return Response.json({ error: "Unknown proposal action." }, { status: 400 });
    const action = payload.action;
    const [row] = await auth.db.select().from(projectProposals).where(eq(projectProposals.projectId, projectId)).limit(1);
    if (!row) return Response.json({ error: "Save the proposal before changing its status." }, { status: 400 });
    const status = cleanStatus(row.status);
    const target = nextStatus(status, action);
    if (!target) return Response.json({ error: `A ${PROPOSAL_STATUS_LABELS[status].toLowerCase()} proposal cannot be ${ACTION_VERBS[action]}. Reload to see the latest version.` }, { status: 409 });
    const now = Date.now();
    // Every update is conditional on the status we read, so two people clicking at once cannot skip a step.
    const unchanged = and(eq(projectProposals.projectId, projectId), eq(projectProposals.status, status), eq(projectProposals.revision, row.revision));

    if (action === "send") {
      const pricing = cleanPricingSnapshot(payload.pricing);
      if (!pricing) return Response.json({ error: "Pricing is missing. Reload the proposal and try again." }, { status: 400 });
      const updated = await auth.db.update(projectProposals).set({ status: target, sentAt: now, decidedAt: null, pricingJson: JSON.stringify(pricing), updatedBy: auth.user.email, updatedAt: now })
        .where(unchanged).returning({ projectId: projectProposals.projectId });
      if (!updated.length) return conflict();
    } else if (action === "revise") {
      const archive = auth.db.insert(proposalRevisions).select(
        auth.db.select({
          projectId: projectProposals.projectId, revision: projectProposals.revision, status: projectProposals.status, proposalJson: projectProposals.proposalJson,
          pricingJson: projectProposals.pricingJson, sentAt: projectProposals.sentAt, decidedAt: projectProposals.decidedAt,
          closedBy: sql<string>`${auth.user.email}`.as("closed_by"), closedAt: sql<number>`${now}`.as("closed_at"),
        }).from(projectProposals).where(unchanged),
      ).onConflictDoNothing();
      const reopen = auth.db.update(projectProposals).set({ status: target, revision: row.revision + 1, sentAt: null, decidedAt: null, pricingJson: null, updatedBy: auth.user.email, updatedAt: now })
        .where(unchanged).returning({ projectId: projectProposals.projectId });
      // D1 runs a batch as one transaction: the archive copy and the new draft land together or not at all.
      const [, reopened] = await auth.db.batch([archive, reopen]);
      if (!reopened.length) return conflict();
    } else {
      const decidedAt = action === "undo" ? null : now;
      // Reopening an expired bid restarts its 30 days and brings the job back to the active list.
      const reopeningExpired = action === "undo" && status === "EXPIRED";
      const updated = await auth.db.update(projectProposals).set({ status: target, decidedAt, ...(reopeningExpired ? { sentAt: now } : {}), updatedBy: auth.user.email, updatedAt: now })
        .where(unchanged).returning({ projectId: projectProposals.projectId });
      if (!updated.length) return conflict();
      if (reopeningExpired) await auth.db.update(projects).set({ status: "ACTIVE", updatedAt: now }).where(eq(projects.id, projectId));
      if (action === "approve") {
        // Approval turns the bid into an install job (I-2026-0001). A second approval after an undo keeps the same job.
        const [project] = await auth.db.select({ organizationId: projects.organizationId }).from(projects).where(eq(projects.id, projectId)).limit(1);
        if (project?.organizationId) {
          const { job } = await ensureInstallJob(auth.db, { projectId, organizationId: project.organizationId, createdBy: auth.user.email, proposalRevision: row.revision });
          return Response.json({ ok: true, status: target, installNumber: job.number });
        }
      }
    }
    return Response.json({ ok: true, status: target });
  } catch (error) { return apiError(error); }
}

function conflict() {
  return Response.json({ error: "Someone else just changed this proposal. Reload to see the latest version." }, { status: 409 });
}
