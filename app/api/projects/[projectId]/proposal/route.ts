import { eq } from "drizzle-orm";
import { organizations, projectProposals, projects, proposalSettings } from "@/db/schema";
import { apiError, getProjectRole, requireApiUser } from "@/app/lib/api";
import { canManagePricing, canViewPricing } from "@/app/lib/access";
import { cleanProposal, cleanSettings, defaultProposal, parseStoredJson } from "@/app/lib/proposal";

type RouteContext = { params: Promise<{ projectId: string }> };

export const dynamic = "force-dynamic";

/** Loads the project's saved proposal (if any), the workspace proposal settings, and company branding. Office roles only. */
export async function GET(_request: Request, context: RouteContext) {
  try {
    const auth = await requireApiUser();
    if (!auth) return Response.json({ error: "Sign in is required." }, { status: 401 });
    const { projectId } = await context.params;
    const role = await getProjectRole(auth.db, projectId, auth.user.email);
    if (!role) return Response.json({ error: "Project not found or not shared with you." }, { status: 404 });
    if (!canViewPricing(role)) return Response.json({ error: "Your user level does not include proposals and pricing." }, { status: 403 });
    const [project] = await auth.db.select({ id: projects.id, organizationId: projects.organizationId }).from(projects).where(eq(projects.id, projectId)).limit(1);
    if (!project?.organizationId) return Response.json({ error: "Proposals are available for projects in a company workspace." }, { status: 400 });
    const [organization] = await auth.db.select({ id: organizations.id, name: organizations.name, logoStorageKey: organizations.logoStorageKey, updatedAt: organizations.updatedAt }).from(organizations).where(eq(organizations.id, project.organizationId)).limit(1);
    if (!organization) return Response.json({ error: "Workspace not found." }, { status: 404 });
    const [settingsRow] = await auth.db.select({ settingsJson: proposalSettings.settingsJson }).from(proposalSettings).where(eq(proposalSettings.organizationId, organization.id)).limit(1);
    const [proposalRow] = await auth.db.select().from(projectProposals).where(eq(projectProposals.projectId, projectId)).limit(1);
    const stored = parseStoredJson(proposalRow?.proposalJson);
    return Response.json({
      role,
      organizationId: organization.id,
      canManageSettings: canManagePricing(role),
      companyLogoUrl: organization.logoStorageKey ? `/api/workspaces/${organization.id}/logo?v=${organization.updatedAt}` : null,
      settings: cleanSettings(parseStoredJson(settingsRow?.settingsJson), organization.name),
      proposal: stored && typeof stored === "object" ? { ...stored, updatedAt: proposalRow?.updatedAt ?? 0, updatedBy: proposalRow?.updatedBy ?? "" } : null,
    });
  } catch (error) { return apiError(error); }
}

/** Saves the proposal text and options. Prices are not stored; they are recalculated from the takeoff each time. */
export async function PUT(request: Request, context: RouteContext) {
  try {
    const auth = await requireApiUser();
    if (!auth) return Response.json({ error: "Sign in is required." }, { status: 401 });
    const { projectId } = await context.params;
    const role = await getProjectRole(auth.db, projectId, auth.user.email);
    if (!role || !canViewPricing(role)) return Response.json({ error: "Owner, Admin, or Designer access is required to edit proposals." }, { status: 403 });
    const [project] = await auth.db.select({ id: projects.id, name: projects.name, siteName: projects.siteName, address: projects.address, companyName: projects.companyName, organizationId: projects.organizationId }).from(projects).where(eq(projects.id, projectId)).limit(1);
    if (!project?.organizationId) return Response.json({ error: "Proposals are available for projects in a company workspace." }, { status: 400 });
    const payload = await request.json() as { proposal?: unknown };
    if (!payload.proposal || typeof payload.proposal !== "object") return Response.json({ error: "The proposal is missing." }, { status: 400 });
    const fallback = defaultProposal(project, cleanSettings(null), null);
    const now = Date.now();
    const cleaned = cleanProposal(payload.proposal, fallback);
    // Save metadata lives in its own columns; undefined keys are dropped by JSON.stringify.
    const proposalJson = JSON.stringify({ ...cleaned, updatedAt: undefined, updatedBy: undefined });
    const proposal = { ...cleaned, updatedAt: now, updatedBy: auth.user.email };
    await auth.db.insert(projectProposals).values({ projectId, proposalJson, updatedBy: auth.user.email, updatedAt: now })
      .onConflictDoUpdate({ target: projectProposals.projectId, set: { proposalJson, updatedBy: auth.user.email, updatedAt: now } });
    return Response.json({ proposal });
  } catch (error) { return apiError(error); }
}
