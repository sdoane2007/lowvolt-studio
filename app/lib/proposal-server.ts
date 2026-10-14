import { inArray, sql } from "drizzle-orm";
import type { getDb } from "@/db";
import { documentCounters, projectProposals } from "@/db/schema";
import { parseStoredJson } from "./proposal";
import { cleanPricingSnapshot, cleanStatus, displayNumber, formatDocumentNumber, type ProposalSummary } from "./proposal-lifecycle";

type Db = ReturnType<typeof getDb>;

/** Reserves the next number for a workspace (P-2026-0001). One atomic upsert, so two people saving at once never get the same number. */
export async function nextDocumentNumber(db: Db, organizationId: string, kind: "P" | "I" | "S", now = new Date()) {
  const year = now.getFullYear();
  const [row] = await db.insert(documentCounters).values({ organizationId, kind, year, value: 1 })
    .onConflictDoUpdate({ target: [documentCounters.organizationId, documentCounters.kind, documentCounters.year], set: { value: sql`${documentCounters.value} + 1` } })
    .returning({ value: documentCounters.value });
  return formatDocumentNumber(kind, year, row.value);
}

/** Number, status, and frozen total for each project's proposal. Callers must only pass projects whose role can see pricing. */
export async function proposalSummaries(db: Db, projectIds: string[]) {
  const summaries = new Map<string, ProposalSummary>();
  for (let start = 0; start < projectIds.length; start += 90) {
    const chunk = projectIds.slice(start, start + 90);
    const rows = await db.select({ projectId: projectProposals.projectId, proposalJson: projectProposals.proposalJson, status: projectProposals.status, revision: projectProposals.revision, pricingJson: projectProposals.pricingJson, sentAt: projectProposals.sentAt, decidedAt: projectProposals.decidedAt, updatedAt: projectProposals.updatedAt })
      .from(projectProposals).where(inArray(projectProposals.projectId, chunk));
    for (const row of rows) {
      const stored = parseStoredJson(row.proposalJson) as { number?: unknown } | null;
      const number = typeof stored?.number === "string" ? stored.number : "";
      summaries.set(row.projectId, {
        number: number ? displayNumber(number, row.revision) : "", status: cleanStatus(row.status), revision: row.revision,
        total: cleanPricingSnapshot(parseStoredJson(row.pricingJson))?.total ?? null, sentAt: row.sentAt, decidedAt: row.decidedAt, updatedAt: row.updatedAt,
      });
    }
  }
  return summaries;
}
