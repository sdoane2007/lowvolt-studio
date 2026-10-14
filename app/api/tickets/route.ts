import { eq } from "drizzle-orm";
import { organizationMembers, organizations } from "@/db/schema";
import { apiError, requireApiUser } from "@/app/lib/api";
import { canEdit, canUpdateDeviceStatus, canViewPricing, isProjectRole } from "@/app/lib/access";
import { listTickets } from "@/app/lib/ticket-server";

export const dynamic = "force-dynamic";

/** Service tickets across every workspace the user belongs to, for the Service page and the home board. */
export async function GET() {
  try {
    const auth = await requireApiUser();
    if (!auth) return Response.json({ error: "Sign in is required." }, { status: 401 });
    const memberships = await auth.db.select({ id: organizations.id, name: organizations.name, role: organizationMembers.role })
      .from(organizationMembers).innerJoin(organizations, eq(organizations.id, organizationMembers.organizationId)).where(eq(organizationMembers.userEmail, auth.user.email));
    const workspaces = memberships.filter((membership) => isProjectRole(membership.role));
    const tickets = (await Promise.all(workspaces.map(async (workspace) => {
      const role = workspace.role as Parameters<typeof canViewPricing>[0];
      return (await listTickets(auth.db, workspace.id, { priced: canViewPricing(role) })).map((ticket) => ({ ...ticket, workspaceId: workspace.id, workspaceName: workspace.name }));
    }))).flat().sort((a, b) => b.createdAt - a.createdAt);
    return Response.json({
      workspaces: workspaces.map((workspace) => { const role = workspace.role as Parameters<typeof canViewPricing>[0]; return { id: workspace.id, name: workspace.name, role, canCreate: canUpdateDeviceStatus(role), canManage: canEdit(role) }; }),
      tickets,
    });
  } catch (error) { return apiError(error); }
}
