import { and, desc, eq } from "drizzle-orm";
import type { getDb } from "@/db";
import { customerSites, customers, organizationMembers, serviceTickets, users } from "@/db/schema";
import { cleanBilling, cleanPriority, cleanTicketStatus, ticketTotals, type ServiceTicket, type TicketPart, type TimeEntry } from "./service-tickets";

type Db = ReturnType<typeof getDb>;
type Row = typeof serviceTickets.$inferSelect;

const parseList = <T>(value: string): T[] => { try { const parsed = JSON.parse(value); return Array.isArray(parsed) ? parsed as T[] : []; } catch { return []; } };

export function publicTicket(row: Row): ServiceTicket {
  return {
    id: row.id, customerId: row.customerId, siteId: row.siteId, number: row.number, title: row.title, problem: row.problem, deviceLabel: row.deviceLabel,
    status: cleanTicketStatus(row.status), priority: cleanPriority(row.priority), billing: cleanBilling(row.billing), scheduledDate: row.scheduledDate,
    techEmails: parseList<string>(row.techEmailsJson).filter(email => typeof email === "string"), resolution: row.resolution,
    parts: parseList<TicketPart>(row.partsJson), time: parseList<TimeEntry>(row.timeJson), tripCharge: row.tripCharge, laborRate: row.laborRate,
    returnReason: row.returnReason, returnDate: row.returnDate, returnTrips: row.returnTrips,
    createdBy: row.createdBy, createdAt: row.createdAt, updatedAt: row.updatedAt, completedAt: row.completedAt, signedAt: row.signedAt,
  };
}

export async function findTicket(db: Db, workspaceId: string, ticketId: string) {
  const [row] = await db.select().from(serviceTickets).where(and(eq(serviceTickets.id, ticketId), eq(serviceTickets.organizationId, workspaceId))).limit(1);
  return row ? publicTicket(row) : null;
}

/** Tickets in a workspace (optionally for one customer), with customer and site names for lists. Totals only for pricing roles. */
export async function listTickets(db: Db, workspaceId: string, options: { customerId?: string; priced: boolean }) {
  const rows = await db.select({ ticket: serviceTickets, customerName: customers.name, siteName: customerSites.name, siteAddress: customerSites.address })
    .from(serviceTickets).innerJoin(customers, eq(customers.id, serviceTickets.customerId)).leftJoin(customerSites, eq(customerSites.id, serviceTickets.siteId))
    .where(options.customerId ? and(eq(serviceTickets.organizationId, workspaceId), eq(serviceTickets.customerId, options.customerId)) : eq(serviceTickets.organizationId, workspaceId))
    .orderBy(desc(serviceTickets.createdAt));
  return rows.map(({ ticket, customerName, siteName, siteAddress }) => {
    const full = publicTicket(ticket);
    return {
      id: full.id, number: full.number, title: full.title, status: full.status, priority: full.priority, billing: full.billing, deviceLabel: full.deviceLabel,
      scheduledDate: full.scheduledDate, techEmails: full.techEmails, customerId: full.customerId, customerName, siteId: full.siteId, siteName: siteName || siteAddress || "",
      createdAt: full.createdAt, updatedAt: full.updatedAt, completedAt: full.completedAt, signedAt: full.signedAt, returnDate: full.returnDate,
      total: options.priced ? ticketTotals(full).billed : null,
    };
  });
}

/** Workspace members who can be put on a call, with display names. */
export async function workspaceCrew(db: Db, workspaceId: string) {
  return db.select({ email: organizationMembers.userEmail, displayName: users.displayName, role: organizationMembers.role })
    .from(organizationMembers).innerJoin(users, eq(users.email, organizationMembers.userEmail)).where(eq(organizationMembers.organizationId, workspaceId));
}
