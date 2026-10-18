import { and, desc, eq } from "drizzle-orm";
import type { getDb } from "@/db";
import { proposalApprovals } from "@/db/schema";

/** The stored signature image for a project's online approval (optionally for one revision), as a PNG response. */
export async function approvalSignatureResponse(db: ReturnType<typeof getDb>, bucket: R2Bucket, projectId: string, revision?: number) {
  const [approval] = await db.select({ storageKey: proposalApprovals.storageKey }).from(proposalApprovals)
    .where(revision == null ? eq(proposalApprovals.projectId, projectId) : and(eq(proposalApprovals.projectId, projectId), eq(proposalApprovals.revision, revision)))
    .orderBy(desc(proposalApprovals.signedAt)).limit(1);
  const object = approval ? await bucket.get(approval.storageKey) : null;
  if (!object) return Response.json({ error: "Signature not found." }, { status: 404 });
  return new Response(object.body, { headers: { "content-type": "image/png", "cache-control": "private, max-age=3600", "x-content-type-options": "nosniff" } });
}
