import { and, eq, sql } from "drizzle-orm";
import type { getDb } from "@/db";
import { customerSites, customers } from "@/db/schema";
import { UserError } from "./api";
import { cleanSite, findSite, type CustomerSite } from "./customer-sites";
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

/** A customer's sites with how many jobs are at each, active first then by name. */
export async function listCustomerSites(db: Db, customerId: string): Promise<CustomerSite[]> {
  const rows = await db.select({
    id: customerSites.id, customerId: customerSites.customerId, name: customerSites.name, address: customerSites.address, contactName: customerSites.contactName,
    phone: customerSites.phone, notes: customerSites.notes, archived: customerSites.archived, createdAt: customerSites.createdAt, updatedAt: customerSites.updatedAt,
    jobCount: sql<number>`(select count(*) from projects p where p.site_id = ${customerSites.id})`,
  }).from(customerSites).where(eq(customerSites.customerId, customerId));
  return rows.map(row => ({ ...row, archived: Boolean(row.archived), jobCount: Number(row.jobCount ?? 0) }))
    .sort((a, b) => Number(a.archived) - Number(b.archived) || (a.name || a.address).localeCompare(b.name || b.address));
}

/** One site, only if it belongs to that customer in that workspace. */
export async function findCustomerSite(db: Db, workspaceId: string, customerId: string, siteId: string) {
  const [row] = await db.select().from(customerSites).where(and(eq(customerSites.id, siteId), eq(customerSites.customerId, customerId), eq(customerSites.organizationId, workspaceId))).limit(1);
  return row ? { ...row, archived: Boolean(row.archived) } : null;
}

/**
 * The site a job should be filed under: the chosen site, or an existing site with the same name and address,
 * or a new site (returned as `newSite` for the caller to insert in its own batch). Null when there is nothing to file.
 */
export async function resolveJobSite(db: Db, options: { workspaceId: string; customerId: string; siteId?: string; siteName: string; address: string; createdBy: string; now: number }) {
  if (options.siteId) {
    const chosen = await findCustomerSite(db, options.workspaceId, options.customerId, options.siteId);
    if (!chosen || chosen.archived) throw new UserError("That site was not found or has been archived. Choose another site.");
    return { siteId: chosen.id, siteName: chosen.name, address: chosen.address, newSite: null };
  }
  const input = cleanSite({ name: options.siteName, address: options.address });
  if (!input) return null;
  const existing = findSite(await db.select({ id: customerSites.id, name: customerSites.name, address: customerSites.address, archived: customerSites.archived }).from(customerSites).where(eq(customerSites.customerId, options.customerId)), input.name, input.address);
  if (existing) return { siteId: existing.id, siteName: input.name, address: input.address, newSite: null };
  const newSite = { id: crypto.randomUUID(), organizationId: options.workspaceId, customerId: options.customerId, ...input, archived: false, createdBy: options.createdBy, createdAt: options.now, updatedAt: options.now };
  return { siteId: newSite.id, siteName: input.name, address: input.address, newSite };
}
