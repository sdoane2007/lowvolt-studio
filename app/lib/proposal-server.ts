import { sql } from "drizzle-orm";
import type { getDb } from "@/db";
import { documentCounters } from "@/db/schema";
import { formatDocumentNumber } from "./proposal-lifecycle";

type Db = ReturnType<typeof getDb>;

/** Reserves the next number for a workspace (P-2026-0001). One atomic upsert, so two people saving at once never get the same number. */
export async function nextDocumentNumber(db: Db, organizationId: string, kind: "P" | "I" | "S", now = new Date()) {
  const year = now.getFullYear();
  const [row] = await db.insert(documentCounters).values({ organizationId, kind, year, value: 1 })
    .onConflictDoUpdate({ target: [documentCounters.organizationId, documentCounters.kind, documentCounters.year], set: { value: sql`${documentCounters.value} + 1` } })
    .returning({ value: documentCounters.value });
  return formatDocumentNumber(kind, year, row.value);
}
