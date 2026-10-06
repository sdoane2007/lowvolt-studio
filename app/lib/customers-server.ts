import { and, eq, sql } from "drizzle-orm";
import type { getDb } from "@/db";
import { customers } from "@/db/schema";
import type { Customer } from "./customers";

type Db = ReturnType<typeof getDb>;

/** Customer columns plus how many jobs are filed under each and when one was last updated. */
export const customerColumns = {
  id: customers.id, organizationId: customers.organizationId, name: customers.name, contactName: customers.contactName, email: customers.email, phone: customers.phone,
  address: customers.address, notes: customers.notes, archived: customers.archived, createdAt: customers.createdAt, updatedAt: customers.updatedAt,
  jobCount: sql<number>`(select count(*) from projects p where p.customer_id = ${customers.id})`,
  lastJobAt: sql<number | null>`(select max(p.updated_at) from projects p where p.customer_id = ${customers.id})`,
};

export function publicCustomer(row: Omit<Customer, "jobCount" | "lastJobAt" | "archived"> & { archived: boolean | number | null; jobCount?: number | string | null; lastJobAt?: number | string | null }): Customer {
  return { ...row, archived: Boolean(row.archived), jobCount: Number(row.jobCount ?? 0), lastJobAt: row.lastJobAt == null ? null : Number(row.lastJobAt) };
}

/** Loads one customer, only if it belongs to the workspace. */
export async function findWorkspaceCustomer(db: Db, workspaceId: string, customerId: string) {
  const [row] = await db.select(customerColumns).from(customers).where(and(eq(customers.id, customerId), eq(customers.organizationId, workspaceId))).limit(1);
  return row ? publicCustomer(row) : null;
}

/** Active customers in the workspace, for duplicate-name checks. */
export async function workspaceCustomerNames(db: Db, workspaceId: string) {
  return db.select({ id: customers.id, name: customers.name, archived: customers.archived }).from(customers).where(eq(customers.organizationId, workspaceId));
}

/** The customer details a project page and proposal need. */
export async function projectCustomer(db: Db, customerId: string | null) {
  if (!customerId) return null;
  const [row] = await db.select({ id: customers.id, name: customers.name, contactName: customers.contactName, email: customers.email, phone: customers.phone, address: customers.address, archived: customers.archived }).from(customers).where(eq(customers.id, customerId)).limit(1);
  return row ? { ...row, archived: Boolean(row.archived) } : null;
}
