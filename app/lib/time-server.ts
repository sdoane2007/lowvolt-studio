import { and, eq, inArray, isNotNull, sql, type SQL } from "drizzle-orm";
import type { getDb } from "@/db";
import { customers, installJobs, organizationMembers, prints, projectProposals, projects, serviceTickets, timeEntries, users } from "@/db/schema";
import { canEdit, canUpdateDeviceStatus, isProjectRole } from "./access";
import { getProjectRole, getWorkspaceRole } from "./api";
import { cleanPricingSnapshot } from "./proposal-lifecycle";
import { parseStoredJson } from "./proposal";
import { cleanPayType, type EntryStatus, type JobType, type TimeEntry } from "./time-tracking";

type Db = ReturnType<typeof getDb>;

const columns = {
  id: timeEntries.id, organizationId: timeEntries.organizationId, userEmail: timeEntries.userEmail, userName: users.displayName, jobType: timeEntries.jobType,
  projectId: timeEntries.projectId, ticketId: timeEntries.ticketId, projectName: projects.name, installNumber: installJobs.number,
  ticketNumber: serviceTickets.number, ticketTitle: serviceTickets.title, customerName: customers.name,
  startedAt: timeEntries.startedAt, endedAt: timeEntries.endedAt, minutes: timeEntries.minutes, note: timeEntries.note, billable: timeEntries.billable, payType: timeEntries.payType,
  status: timeEntries.status, approvedBy: timeEntries.approvedBy, approvedAt: timeEntries.approvedAt,
};

/** Time entries with the person's name, the job's number and title, and the customer, for lists and timesheets. */
export async function entriesWhere(db: Db, where: SQL | undefined) {
  const rows = await db.select(columns).from(timeEntries)
    .innerJoin(users, eq(users.email, timeEntries.userEmail))
    .leftJoin(projects, eq(projects.id, timeEntries.projectId))
    .leftJoin(installJobs, eq(installJobs.projectId, timeEntries.projectId))
    .leftJoin(serviceTickets, eq(serviceTickets.id, timeEntries.ticketId))
    .leftJoin(customers, eq(customers.id, timeEntries.customerId))
    .where(where).orderBy(timeEntries.startedAt);
  return rows.map((row): TimeEntry & { organizationId: string } => ({
    id: row.id, organizationId: row.organizationId, userEmail: row.userEmail, userName: row.userName || row.userEmail, jobType: row.jobType as JobType,
    projectId: row.projectId, ticketId: row.ticketId,
    jobLabel: row.jobType === "SERVICE" ? row.ticketTitle || "Service call" : row.projectName || "Install",
    jobNumber: row.jobType === "SERVICE" ? row.ticketNumber || "" : row.installNumber || "",
    customerName: row.customerName || "", startedAt: row.startedAt, endedAt: row.endedAt, minutes: row.minutes, note: row.note, billable: Boolean(row.billable), payType: cleanPayType(row.payType),
    status: row.status === "APPROVED" ? "APPROVED" : "PENDING" as EntryStatus, approvedBy: row.approvedBy, approvedAt: row.approvedAt,
  }));
}

/**
 * The job a time entry belongs to, checked against the user's access: technicians and office on the project for installs,
 * anyone who works calls in the workspace for service. Service calls default to billable unless they are warranty or contract.
 */
export async function resolveJob(db: Db, email: string, input: { jobType: unknown; projectId?: unknown; ticketId?: unknown }) {
  if (input.jobType === "INSTALL" && typeof input.projectId === "string") {
    const role = await getProjectRole(db, input.projectId, email);
    if (!role || !canUpdateDeviceStatus(role)) return { error: "You are not on this job." } as const;
    const [project] = await db.select({ organizationId: projects.organizationId, customerId: projects.customerId }).from(projects).where(eq(projects.id, input.projectId)).limit(1);
    if (!project?.organizationId) return { error: "Time can be logged on jobs in a company workspace." } as const;
    return { organizationId: project.organizationId, jobType: "INSTALL" as const, projectId: input.projectId, ticketId: null, customerId: project.customerId, billable: false, office: canEdit(role) };
  }
  if (input.jobType === "SERVICE" && typeof input.ticketId === "string") {
    const [ticket] = await db.select({ organizationId: serviceTickets.organizationId, customerId: serviceTickets.customerId, billing: serviceTickets.billing }).from(serviceTickets).where(eq(serviceTickets.id, input.ticketId)).limit(1);
    if (!ticket) return { error: "Service call not found." } as const;
    const role = await getWorkspaceRole(db, ticket.organizationId, email);
    if (!role || !canUpdateDeviceStatus(role)) return { error: "You are not on this service call." } as const;
    return { organizationId: ticket.organizationId, jobType: "SERVICE" as const, projectId: null, ticketId: input.ticketId, customerId: ticket.customerId, billable: ticket.billing === "BILLABLE", office: canEdit(role) };
  }
  return { error: "Choose the install or service call." } as const;
}

/** Workspaces where the user is office (sees and approves everyone's time) and the ones where they only see their own. */
export async function timeScopes(db: Db, email: string) {
  const rows = await db.select({ organizationId: organizationMembers.organizationId, role: organizationMembers.role }).from(organizationMembers).where(eq(organizationMembers.userEmail, email));
  const valid = rows.filter(row => isProjectRole(row.role));
  return { office: valid.filter(row => canEdit(row.role as Parameters<typeof canEdit>[0])).map(row => row.organizationId), member: valid.map(row => row.organizationId) };
}

/** Hours logged on an install job against its budget: the labor hours frozen on the sent proposal, or else the quoted hours on its prints. */
export async function installBudget(db: Db, projectId: string) {
  const [proposal] = await db.select({ pricingJson: projectProposals.pricingJson }).from(projectProposals).where(eq(projectProposals.projectId, projectId)).limit(1);
  const pricing = cleanPricingSnapshot(parseStoredJson(proposal?.pricingJson));
  const proposalHours = pricing ? pricing.sections.reduce((sum, section) => sum + section.laborHours, 0) : 0;
  if (proposalHours > 0) return { hours: Math.round(proposalHours * 100) / 100, source: "proposal" as const };
  const [quoted] = await db.select({ hours: sql<number | null>`sum(${prints.quotedHours})` }).from(prints).where(eq(prints.projectId, projectId));
  const hours = Number(quoted?.hours ?? 0);
  return hours > 0 ? { hours: Math.round(hours * 100) / 100, source: "quoted" as const } : { hours: null, source: null };
}

/** Minutes logged per project, for the Installs list. */
export async function minutesByProject(db: Db, projectIds: string[]) {
  const totals = new Map<string, number>();
  for (let start = 0; start < projectIds.length; start += 90) {
    const rows = await db.select({ projectId: timeEntries.projectId, minutes: sql<number>`sum(${timeEntries.minutes})` }).from(timeEntries)
      .where(and(inArray(timeEntries.projectId, projectIds.slice(start, start + 90)), isNotNull(timeEntries.endedAt))).groupBy(timeEntries.projectId);
    for (const row of rows) if (row.projectId) totals.set(row.projectId, Number(row.minutes || 0));
  }
  return totals;
}

/** Budgeted labor hours for many installs at once (same rule as installBudget), for lists. */
export async function installBudgets(db: Db, projectIds: string[]) {
  const budgets = new Map<string, number>();
  for (let start = 0; start < projectIds.length; start += 90) {
    const chunk = projectIds.slice(start, start + 90);
    const proposals = await db.select({ projectId: projectProposals.projectId, pricingJson: projectProposals.pricingJson }).from(projectProposals).where(inArray(projectProposals.projectId, chunk));
    for (const row of proposals) {
      const pricing = cleanPricingSnapshot(parseStoredJson(row.pricingJson));
      const hours = pricing ? pricing.sections.reduce((sum, section) => sum + section.laborHours, 0) : 0;
      if (hours > 0) budgets.set(row.projectId, Math.round(hours * 100) / 100);
    }
    const quoted = await db.select({ projectId: prints.projectId, hours: sql<number | null>`sum(${prints.quotedHours})` }).from(prints).where(inArray(prints.projectId, chunk)).groupBy(prints.projectId);
    for (const row of quoted) if (!budgets.has(row.projectId) && Number(row.hours) > 0) budgets.set(row.projectId, Math.round(Number(row.hours) * 100) / 100);
  }
  return budgets;
}
