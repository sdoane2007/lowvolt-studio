import { and, desc, eq } from "drizzle-orm";
import { customers, organizations, projects, proposals } from "@/db/schema";
import { apiError, requireWorkspaceAccess } from "@/app/lib/api";
import { canViewPricing } from "@/app/lib/access";
import { cleanProposalContent } from "@/app/lib/proposal";
import { cleanDate, cleanTitle, insertProposal, validateLinks } from "@/app/lib/proposal-server";

type RouteContext = { params: Promise<{ workspaceId: string }> };
const DENIED = "Proposals are limited to office users.";

export async function GET(request: Request, context: RouteContext) {
  try {
    const { workspaceId } = await context.params;
    const auth = await requireWorkspaceAccess(workspaceId, canViewPricing, DENIED);
    if ("response" in auth) return auth.response;
    const projectId = new URL(request.url).searchParams.get("projectId");
    const rows = await auth.db.select({
      id: proposals.id, number: proposals.number, title: proposals.title, status: proposals.status, total: proposals.total, updatedAt: proposals.updatedAt, createdAt: proposals.createdAt,
      projectId: proposals.projectId, projectName: projects.name, customerId: proposals.customerId, customerName: customers.name,
    }).from(proposals).leftJoin(projects, eq(proposals.projectId, projects.id)).leftJoin(customers, eq(proposals.customerId, customers.id))
      .where(projectId ? and(eq(proposals.organizationId, workspaceId), eq(proposals.projectId, projectId)) : eq(proposals.organizationId, workspaceId))
      .orderBy(desc(proposals.number));
    return Response.json({ proposals: rows });
  } catch (error) { return apiError(error); }
}

export async function POST(request: Request, context: RouteContext) {
  try {
    const { workspaceId } = await context.params;
    const auth = await requireWorkspaceAccess(workspaceId, canViewPricing, DENIED);
    if ("response" in auth) return auth.response;
    const payload = await request.json() as { title?: unknown; projectId?: unknown; customerId?: unknown; validUntil?: unknown; content?: unknown };
    const links = await validateLinks(auth.db, workspaceId, { projectId: payload.projectId ?? null, customerId: payload.customerId ?? null });
    if (links.error) return Response.json({ error: links.error }, { status: 400 });
    const [workspace] = await auth.db.select({ laborRate: organizations.laborRate }).from(organizations).where(eq(organizations.id, workspaceId)).limit(1);
    const rawContent = payload.content && typeof payload.content === "object" ? payload.content as Record<string, unknown> : {};
    // New proposals start at the workspace labor rate unless one was supplied.
    const content = cleanProposalContent({ laborRate: workspace?.laborRate ?? 0, ...rawContent });
    const now = Date.now(), id = crypto.randomUUID();
    const number = await insertProposal(auth.db, {
      id, organizationId: workspaceId, projectId: links.projectId ?? null, customerId: links.customerId ?? null,
      title: cleanTitle(payload.title) || "New proposal", status: "DRAFT", validUntil: cleanDate(payload.validUntil), content,
      createdBy: auth.user.email, createdAt: now, updatedAt: now, statusChangedAt: now,
    });
    return Response.json({ proposal: { id, number } }, { status: 201 });
  } catch (error) { return apiError(error); }
}
