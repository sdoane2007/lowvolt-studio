import { and, eq } from "drizzle-orm";
import { customers, organizations, projects, proposals } from "@/db/schema";
import { apiError, requireWorkspaceAccess } from "@/app/lib/api";
import { canManagePricing, canViewPricing } from "@/app/lib/access";
import { cleanProposalContent, proposalTotals } from "@/app/lib/proposal";
import { cleanDate, cleanTitle, isProposalStatus, parseContent, projectQuotedHours, validateLinks } from "@/app/lib/proposal-server";

type RouteContext = { params: Promise<{ workspaceId: string; proposalId: string }> };
const DENIED = "Proposals are limited to office users.";
const scope = (workspaceId: string, proposalId: string) => and(eq(proposals.id, proposalId), eq(proposals.organizationId, workspaceId));

export async function GET(_request: Request, context: RouteContext) {
  try {
    const { workspaceId, proposalId } = await context.params;
    const auth = await requireWorkspaceAccess(workspaceId, canViewPricing, DENIED);
    if ("response" in auth) return auth.response;
    const [row] = await auth.db.select().from(proposals).where(scope(workspaceId, proposalId)).limit(1);
    if (!row) return Response.json({ error: "Proposal not found." }, { status: 404 });
    const [workspace] = await auth.db.select({ id: organizations.id, name: organizations.name, logoStorageKey: organizations.logoStorageKey, updatedAt: organizations.updatedAt, laborRate: organizations.laborRate }).from(organizations).where(eq(organizations.id, workspaceId)).limit(1);
    const [project] = row.projectId ? await auth.db.select({ id: projects.id, name: projects.name, siteName: projects.siteName, address: projects.address, companyName: projects.companyName }).from(projects).where(eq(projects.id, row.projectId)).limit(1) : [];
    const [customer] = row.customerId ? await auth.db.select().from(customers).where(eq(customers.id, row.customerId)).limit(1) : [];
    const { contentJson, ...proposal } = row;
    return Response.json({
      role: auth.role,
      canDelete: canManagePricing(auth.role),
      proposal: { ...proposal, content: parseContent(contentJson) },
      workspace: workspace && { id: workspace.id, name: workspace.name, laborRate: workspace.laborRate, logoUrl: workspace.logoStorageKey ? `/api/workspaces/${workspace.id}/logo?v=${workspace.updatedAt}` : null },
      project: project ? { ...project, quotedHours: await projectQuotedHours(auth.db, project.id) } : null,
      customer: customer ? { id: customer.id, name: customer.name, contactName: customer.contactName, email: customer.email, phone: customer.phone, address: customer.address } : null,
    });
  } catch (error) { return apiError(error); }
}

export async function PATCH(request: Request, context: RouteContext) {
  try {
    const { workspaceId, proposalId } = await context.params;
    const auth = await requireWorkspaceAccess(workspaceId, canViewPricing, DENIED);
    if ("response" in auth) return auth.response;
    const [existing] = await auth.db.select({ status: proposals.status }).from(proposals).where(scope(workspaceId, proposalId)).limit(1);
    if (!existing) return Response.json({ error: "Proposal not found." }, { status: 404 });
    const payload = await request.json() as Record<string, unknown>;
    const now = Date.now();
    const changes: Partial<typeof proposals.$inferInsert> = { updatedAt: now };
    if ("title" in payload) changes.title = cleanTitle(payload.title) || "Untitled proposal";
    if ("validUntil" in payload) changes.validUntil = cleanDate(payload.validUntil);
    if ("status" in payload) {
      if (!isProposalStatus(payload.status)) return Response.json({ error: "Choose a valid proposal status." }, { status: 400 });
      changes.status = payload.status;
      if (payload.status !== existing.status) changes.statusChangedAt = now;
    }
    const links = await validateLinks(auth.db, workspaceId, { customerId: payload.customerId, projectId: payload.projectId });
    if (links.error) return Response.json({ error: links.error }, { status: 400 });
    if (links.customerId !== undefined) changes.customerId = links.customerId;
    if (links.projectId !== undefined) changes.projectId = links.projectId;
    if ("content" in payload) {
      const content = cleanProposalContent(payload.content);
      changes.contentJson = JSON.stringify(content);
      changes.total = proposalTotals(content).total;
    }
    await auth.db.update(proposals).set(changes).where(scope(workspaceId, proposalId));
    return Response.json({ updatedAt: now, total: changes.total });
  } catch (error) { return apiError(error); }
}

export async function DELETE(_request: Request, context: RouteContext) {
  try {
    const { workspaceId, proposalId } = await context.params;
    const auth = await requireWorkspaceAccess(workspaceId, canManagePricing, "Only workspace owners and admins can delete proposals.");
    if ("response" in auth) return auth.response;
    await auth.db.delete(proposals).where(scope(workspaceId, proposalId));
    return Response.json({ ok: true });
  } catch (error) { return apiError(error); }
}
