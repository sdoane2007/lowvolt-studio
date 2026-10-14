import { and, eq } from "drizzle-orm";
import { proposalRevisions } from "@/db/schema";
import { apiError, getProjectRole, requireApiUser } from "@/app/lib/api";
import { canViewPricing } from "@/app/lib/access";
import { parseStoredJson } from "@/app/lib/proposal";
import { cleanPricingSnapshot, cleanStatus } from "@/app/lib/proposal-lifecycle";

type RouteContext = { params: Promise<{ projectId: string; revision: string }> };

export const dynamic = "force-dynamic";

/** One archived revision, exactly as it was when the next revision was started. */
export async function GET(_request: Request, context: RouteContext) {
  try {
    const auth = await requireApiUser();
    if (!auth) return Response.json({ error: "Sign in is required." }, { status: 401 });
    const { projectId, revision: revisionParam } = await context.params;
    const role = await getProjectRole(auth.db, projectId, auth.user.email);
    if (!role) return Response.json({ error: "Project not found or not shared with you." }, { status: 404 });
    if (!canViewPricing(role)) return Response.json({ error: "Your user level does not include proposals and pricing." }, { status: 403 });
    const revision = Number(revisionParam);
    if (!Number.isInteger(revision) || revision < 0) return Response.json({ error: "Revision not found." }, { status: 404 });
    const [row] = await auth.db.select().from(proposalRevisions).where(and(eq(proposalRevisions.projectId, projectId), eq(proposalRevisions.revision, revision))).limit(1);
    if (!row) return Response.json({ error: "Revision not found." }, { status: 404 });
    return Response.json({
      revision: row.revision,
      status: cleanStatus(row.status),
      sentAt: row.sentAt,
      decidedAt: row.decidedAt,
      closedAt: row.closedAt,
      closedBy: row.closedBy,
      proposal: parseStoredJson(row.proposalJson),
      pricing: cleanPricingSnapshot(parseStoredJson(row.pricingJson)),
    });
  } catch (error) { return apiError(error); }
}
