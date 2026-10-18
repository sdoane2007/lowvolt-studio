import { and, desc, eq } from "drizzle-orm";
import { getDb, getRuntimeBindings } from "@/db";
import { projectProposals, projects, proposalApprovals, proposalRevisions } from "@/db/schema";
import { workspaceBranding, findLink } from "./email-server";
import { cleanProposal, defaultProposal, parseStoredJson, type Proposal, type ProposalPricing, type ProposalSettings } from "./proposal";
import { cleanPricingSnapshot, cleanStatus, displayNumber } from "./proposal-lifecycle";
import { isTokenShape, proposalLinkView } from "./share-links";

export type PublicProposal = {
  view: ReturnType<typeof proposalLinkView>;
  projectId: string; organizationId: string; revision: number; createdBy: string; recipient: string; tokenHash: string;
  proposal: Proposal; pricing: ProposalPricing; settings: ProposalSettings; hasLogo: boolean; logoVersion: number;
  approval: { signerName: string; signerTitle: string; signedAt: number } | null;
};

/**
 * Everything a customer link may show, for the page and the approve route. Signed-out customers only ever reach a
 * project through a valid token, and only the revision the link was sent for.
 */
export async function loadPublicProposal(token: string): Promise<PublicProposal | null> {
  if (!isTokenShape(token)) return null;
  const bindings = await getRuntimeBindings();
  const db = getDb(bindings.DB);
  const link = await findLink(db, token);
  if (!link || link.kind !== "PROPOSAL" || !link.projectId || link.revision == null) return null;
  const [project] = await db.select({ id: projects.id, name: projects.name, siteName: projects.siteName, address: projects.address, companyName: projects.companyName, organizationId: projects.organizationId }).from(projects).where(eq(projects.id, link.projectId)).limit(1);
  if (!project || project.organizationId !== link.organizationId) return null;
  const [current] = await db.select().from(projectProposals).where(eq(projectProposals.projectId, project.id)).limit(1);
  const view = proposalLinkView(link, current ? { status: cleanStatus(current.status), revision: current.revision } : null);
  if (view === "unavailable") return null;
  // The current revision, or the archived copy of the revision this link was sent for.
  let source: { proposalJson: string; pricingJson: string | null } | undefined = current && current.revision === link.revision ? current : undefined;
  if (!source) [source] = await db.select({ proposalJson: proposalRevisions.proposalJson, pricingJson: proposalRevisions.pricingJson }).from(proposalRevisions).where(and(eq(proposalRevisions.projectId, project.id), eq(proposalRevisions.revision, link.revision))).limit(1);
  const pricing = cleanPricingSnapshot(parseStoredJson(source?.pricingJson));
  if (!source || !pricing) return null;
  const branding = await workspaceBranding(db, link.organizationId);
  const stored = cleanProposal(parseStoredJson(source.proposalJson), defaultProposal(project, branding.settings, null));
  const [approval] = await db.select({ signerName: proposalApprovals.signerName, signerTitle: proposalApprovals.signerTitle, signedAt: proposalApprovals.signedAt, revision: proposalApprovals.revision })
    .from(proposalApprovals).where(eq(proposalApprovals.projectId, project.id)).orderBy(desc(proposalApprovals.signedAt)).limit(1);
  return {
    view, projectId: project.id, organizationId: link.organizationId, revision: link.revision, createdBy: link.createdBy, recipient: link.recipient, tokenHash: link.tokenHash,
    proposal: { ...stored, number: displayNumber(stored.number, link.revision) }, pricing, settings: branding.settings,
    hasLogo: Boolean(branding.logoStorageKey), logoVersion: branding.updatedAt,
    approval: approval && approval.revision === link.revision && view === "approved" ? approval : null,
  };
}
