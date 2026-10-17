import { and, eq, inArray, ne } from "drizzle-orm";
import { customers, installJobs, organizationMembers, projects, serviceTickets } from "@/db/schema";
import { apiError, requireApiUser } from "@/app/lib/api";
import { canUpdateDeviceStatus, isProjectRole } from "@/app/lib/access";

export const dynamic = "force-dynamic";

/** Open installs and service calls the user can log time on, for the timesheet's job picker. Assigned jobs come first. */
export async function GET() {
  try {
    const auth = await requireApiUser();
    if (!auth) return Response.json({ error: "Sign in is required." }, { status: 401 });
    const memberships = await auth.db.select({ organizationId: organizationMembers.organizationId, role: organizationMembers.role }).from(organizationMembers).where(eq(organizationMembers.userEmail, auth.user.email));
    const orgIds = memberships.filter(row => isProjectRole(row.role) && canUpdateDeviceStatus(row.role as Parameters<typeof canUpdateDeviceStatus>[0])).map(row => row.organizationId);
    if (!orgIds.length) return Response.json({ jobs: [] });
    const me = auth.user.email.toLowerCase();
    const installs = await auth.db.select({ projectId: installJobs.projectId, number: installJobs.number, name: projects.name, techs: installJobs.techEmailsJson, customerName: customers.name })
      .from(installJobs).innerJoin(projects, eq(projects.id, installJobs.projectId)).leftJoin(customers, eq(customers.id, projects.customerId))
      .where(and(inArray(installJobs.organizationId, orgIds), ne(installJobs.status, "COMPLETE")));
    const tickets = await auth.db.select({ ticketId: serviceTickets.id, number: serviceTickets.number, title: serviceTickets.title, techs: serviceTickets.techEmailsJson, customerName: customers.name })
      .from(serviceTickets).innerJoin(customers, eq(customers.id, serviceTickets.customerId))
      .where(and(inArray(serviceTickets.organizationId, orgIds), ne(serviceTickets.status, "COMPLETED")));
    const assigned = (json: string) => { try { return (JSON.parse(json) as string[]).includes(me); } catch { return false; } };
    const jobs = [
      ...installs.map(row => ({ key: `INSTALL:${row.projectId}`, jobType: "INSTALL", projectId: row.projectId, ticketId: null, label: `${row.number} · ${row.name}`, customerName: row.customerName || "", assigned: assigned(row.techs) })),
      ...tickets.map(row => ({ key: `SERVICE:${row.ticketId}`, jobType: "SERVICE", projectId: null, ticketId: row.ticketId, label: `${row.number} · ${row.title}`, customerName: row.customerName, assigned: assigned(row.techs) })),
    ].sort((a, b) => Number(b.assigned) - Number(a.assigned) || a.label.localeCompare(b.label));
    return Response.json({ jobs });
  } catch (error) { return apiError(error); }
}
