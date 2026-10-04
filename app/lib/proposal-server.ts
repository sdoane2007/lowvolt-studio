import { and, eq, sql } from "drizzle-orm";
import type { getDb } from "@/db";
import { customers, prints, projects, proposals } from "@/db/schema";
import { cleanProposalContent, isProposalStatus, proposalTotals, type ProposalContent } from "./proposal";

type Db = ReturnType<typeof getDb>;

export function parseContent(json: string): ProposalContent {
  try { return cleanProposalContent(JSON.parse(json)); } catch { return cleanProposalContent({}); }
}

/** Customer and project links must belong to the same workspace as the proposal. */
export async function validateLinks(db: Db, workspaceId: string, links: { customerId?: unknown; projectId?: unknown }) {
  const result: { customerId?: string | null; projectId?: string | null; error?: string } = {};
  if (links.customerId !== undefined) {
    if (links.customerId === null || links.customerId === "") result.customerId = null;
    else {
      const [row] = typeof links.customerId === "string" ? await db.select({ id: customers.id }).from(customers).where(and(eq(customers.id, links.customerId), eq(customers.organizationId, workspaceId))).limit(1) : [];
      if (!row) return { error: "That customer is not in this workspace." };
      result.customerId = row.id;
    }
  }
  if (links.projectId !== undefined) {
    if (links.projectId === null || links.projectId === "") result.projectId = null;
    else {
      const [row] = typeof links.projectId === "string" ? await db.select({ id: projects.id }).from(projects).where(and(eq(projects.id, links.projectId), eq(projects.organizationId, workspaceId))).limit(1) : [];
      if (!row) return { error: "That project is not in this workspace." };
      result.projectId = row.id;
    }
  }
  return result;
}

export async function projectQuotedHours(db: Db, projectId: string) {
  const [row] = await db.select({ hours: sql<number | null>`sum(${prints.quotedHours})` }).from(prints).where(eq(prints.projectId, projectId));
  return row?.hours == null ? null : Number(row.hours);
}

/** Inserts with the next proposal number, retrying if two people create one at the same moment. */
export async function insertProposal(db: Db, values: Omit<typeof proposals.$inferInsert, "number" | "total" | "contentJson"> & { content: ProposalContent }) {
  const { content, ...rest } = values;
  for (let attempt = 0; attempt < 5; attempt++) {
    const [row] = await db.select({ max: sql<number | null>`max(${proposals.number})` }).from(proposals).where(eq(proposals.organizationId, values.organizationId));
    const number = Number(row?.max ?? 1000) + 1;
    try {
      await db.insert(proposals).values({ ...rest, number, contentJson: JSON.stringify(content), total: proposalTotals(content).total });
      return number;
    } catch (error) {
      if (!(error instanceof Error) || !/UNIQUE/i.test(`${error.message} ${(error as { cause?: Error }).cause?.message ?? ""}`)) throw error;
    }
  }
  throw new Error("A proposal number could not be assigned. Please try again.");
}

export const cleanTitle = (value: unknown) => typeof value === "string" ? value.trim().replace(/\s+/g, " ").slice(0, 160) : "";
export const cleanDate = (value: unknown) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
export { isProposalStatus };
