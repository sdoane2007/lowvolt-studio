import { desc, eq } from "drizzle-orm";
import { organizations, projectProposals, projects, proposalRevisions, proposalSettings } from "@/db/schema";
import { apiError, getProjectRole, requireApiUser } from "@/app/lib/api";
import { canManagePricing, canViewPricing } from "@/app/lib/access";
import { cleanProposal, cleanSettings, defaultProposal, parseStoredJson } from "@/app/lib/proposal";
import { cleanPricingSnapshot, cleanStatus, displayNumber, type ProposalRevisionSummary } from "@/app/lib/proposal-lifecycle";
import { nextDocumentNumber } from "@/app/lib/proposal-server";

type RouteContext = { params: Promise<{ projectId: string }> };

export const dynamic = "force-dynamic";

const storedNumber = (json: string | null | undefined) => {
  const stored = parseStoredJson(json);
  return stored && typeof stored === "object" && typeof (stored as { number?: unknown }).number === "string" ? (stored as { number: string }).number : "";
};

/** Loads the project's saved proposal (if any), its status and revision history, the workspace proposal settings, and company branding. Office roles only. */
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
    const revisionRows = await auth.db.select({
      revision: proposalRevisions.revision, status: proposalRevisions.status, proposalJson: proposalRevisions.proposalJson, pricingJson: proposalRevisions.pricingJson,
      sentAt: proposalRevisions.sentAt, decidedAt: proposalRevisions.decidedAt, closedAt: proposalRevisions.closedAt,
    }).from(proposalRevisions).where(eq(proposalRevisions.projectId, projectId)).orderBy(desc(proposalRevisions.revision));
    const revisions: ProposalRevisionSummary[] = revisionRows.map(row => ({
      revision: row.revision, number: displayNumber(storedNumber(row.proposalJson), row.revision), status: cleanStatus(row.status),
      total: cleanPricingSnapshot(parseStoredJson(row.pricingJson))?.total ?? null, sentAt: row.sentAt, decidedAt: row.decidedAt, closedAt: row.closedAt,
    }));
    const stored = parseStoredJson(proposalRow?.proposalJson);
    return Response.json({
      role,
      organizationId: organization.id,
      canManageSettings: canManagePricing(role),
      companyLogoUrl: organization.logoStorageKey ? `/api/workspaces/${organization.id}/logo?v=${organization.updatedAt}` : null,
      settings: cleanSettings(parseStoredJson(settingsRow?.settingsJson), organization.name),
      proposal: stored && typeof stored === "object" ? { ...stored, updatedAt: proposalRow?.updatedAt ?? 0, updatedBy: proposalRow?.updatedBy ?? "" } : null,
      lifecycle: {
        status: cleanStatus(proposalRow?.status),
        revision: proposalRow?.revision ?? 0,
        sentAt: proposalRow?.sentAt ?? null,
        decidedAt: proposalRow?.decidedAt ?? null,
        pricing: cleanPricingSnapshot(parseStoredJson(proposalRow?.pricingJson)),
      },
      revisions,
    });
  } catch (error) { return apiError(error); }
}

/** Saves the proposal text and options while it is a draft. The proposal number is assigned on the first save and never changes. */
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
    const [existing] = await auth.db.select({ status: projectProposals.status, proposalJson: projectProposals.proposalJson }).from(projectProposals).where(eq(projectProposals.projectId, projectId)).limit(1);
    if (existing && cleanStatus(existing.status) !== "DRAFT") return Response.json({ error: "This proposal has been sent and is locked. Create a revision to change it." }, { status: 409 });
    // The number is system controlled: keep the one already issued, or reserve the next one for a first save.
    const number = storedNumber(existing?.proposalJson) || await nextDocumentNumber(auth.db, project.organizationId, "P");
    const fallback = defaultProposal(project, cleanSettings(null), null);
    const now = Date.now();
    const cleaned = { ...cleanProposal(payload.proposal, fallback), number };
    // Save metadata lives in its own columns; undefined keys are dropped by JSON.stringify.
    const proposalJson = JSON.stringify({ ...cleaned, updatedAt: undefined, updatedBy: undefined });
    const saved = await auth.db.insert(projectProposals).values({ projectId, proposalJson, updatedBy: auth.user.email, updatedAt: now })
      .onConflictDoUpdate({ target: projectProposals.projectId, set: { proposalJson, updatedBy: auth.user.email, updatedAt: now }, setWhere: eq(projectProposals.status, "DRAFT") })
      .returning({ projectId: projectProposals.projectId });
    if (!saved.length) return Response.json({ error: "This proposal was just sent and is locked. Reload to see the latest version." }, { status: 409 });
    return Response.json({ proposal: { ...cleaned, updatedAt: now, updatedBy: auth.user.email } });
  } catch (error) { return apiError(error); }
}
