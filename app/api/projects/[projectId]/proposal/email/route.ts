import { desc, eq } from "drizzle-orm";
import { projectProposals, projects, proposalApprovals, shareLinks } from "@/db/schema";
import { apiError, getProjectRole, requireApiUser } from "@/app/lib/api";
import { canViewPricing } from "@/app/lib/access";
import { EmailNotConfiguredError, emailConfigured, emailLayout, parseRecipients, sendEmail } from "@/app/lib/email";
import { appOrigin, createProposalLink, emailApiError, emailHistory, logEmail, workspaceBranding } from "@/app/lib/email-server";
import { parseStoredJson } from "@/app/lib/proposal";
import { cleanPricingSnapshot, cleanStatus, displayNumber } from "@/app/lib/proposal-lifecycle";

type RouteContext = { params: Promise<{ projectId: string }> };

export const dynamic = "force-dynamic";

const money = (value: number) => value.toLocaleString("en-US", { style: "currency", currency: "USD" });

async function officeAccess(projectId: string) {
  const auth = await requireApiUser();
  if (!auth) return { response: Response.json({ error: "Sign in is required." }, { status: 401 }) };
  const role = await getProjectRole(auth.db, projectId, auth.user.email);
  if (!role || !canViewPricing(role)) return { response: Response.json({ error: "Owner, Admin, or Designer access is required to email proposals." }, { status: 403 }) };
  return { auth };
}

/** Emails sent for this proposal and the customer's online approval, if any. */
export async function GET(_request: Request, context: RouteContext) {
  try {
    const { projectId } = await context.params;
    const { auth, response } = await officeAccess(projectId);
    if (!auth) return response;
    const [approval] = await auth.db.select({ revision: proposalApprovals.revision, signerName: proposalApprovals.signerName, signerTitle: proposalApprovals.signerTitle, signedAt: proposalApprovals.signedAt })
      .from(proposalApprovals).where(eq(proposalApprovals.projectId, projectId)).orderBy(desc(proposalApprovals.signedAt)).limit(1);
    const [viewed] = await auth.db.select({ viewedAt: shareLinks.viewedAt }).from(shareLinks).where(eq(shareLinks.projectId, projectId)).orderBy(desc(shareLinks.viewedAt)).limit(1);
    return Response.json({
      configured: emailConfigured(),
      lastViewedAt: viewed?.viewedAt ?? null,
      history: await emailHistory(auth.db, { projectId }),
      approval: approval ? { ...approval, imageUrl: `/api/projects/${projectId}/proposal/signature?v=${approval.signedAt}` } : null,
    });
  } catch (error) { return apiError(error); }
}

/**
 * Emails the sent proposal to the customer with a private link to read and approve it online.
 * `{ to, message, requestId }`: the same requestId (one per click) is sent as the idempotency key, so a retry never sends twice.
 */
export async function POST(request: Request, context: RouteContext) {
  try {
    const { projectId } = await context.params;
    const { auth, response } = await officeAccess(projectId);
    if (!auth) return response;
    if (!emailConfigured()) throw new EmailNotConfiguredError();
    const payload = await request.json() as { to?: unknown; message?: unknown; requestId?: unknown };
    const to = parseRecipients(payload.to, 5);
    if (!to) return Response.json({ error: "Enter up to 5 valid email addresses, separated by commas." }, { status: 400 });
    const requestId = typeof payload.requestId === "string" && /^[\w-]{8,80}$/.test(payload.requestId) ? payload.requestId : crypto.randomUUID();
    const note = typeof payload.message === "string" ? payload.message.trim().slice(0, 2000) : "";

    const [project] = await auth.db.select({ organizationId: projects.organizationId, name: projects.name }).from(projects).where(eq(projects.id, projectId)).limit(1);
    if (!project?.organizationId) return Response.json({ error: "Proposals are available for projects in a company workspace." }, { status: 400 });
    const [row] = await auth.db.select().from(projectProposals).where(eq(projectProposals.projectId, projectId)).limit(1);
    if (!row || cleanStatus(row.status) !== "SENT") return Response.json({ error: "Only a sent proposal can be emailed. Mark it as sent first." }, { status: 409 });
    const stored = parseStoredJson(row.proposalJson) as Record<string, unknown> | null;
    const pricing = cleanPricingSnapshot(parseStoredJson(row.pricingJson));
    const number = displayNumber(typeof stored?.number === "string" ? stored.number : "", row.revision);
    const title = typeof stored?.title === "string" && stored.title ? stored.title : project.name;
    const contact = typeof stored?.clientContact === "string" ? stored.clientContact.split(",")[0].trim() : "";

    const { settings } = await workspaceBranding(auth.db, project.organizationId);
    const company = settings.companyName || "Your contractor";
    const token = await createProposalLink(auth.db, { organizationId: project.organizationId, projectId, revision: row.revision, recipient: to.join(", "), createdBy: auth.user.email });
    const url = `${appOrigin(request)}/p/${token}`;
    const subject = `Proposal ${number} from ${company}: ${title}`;
    const { html, text } = emailLayout({
      company, accent: settings.accentColor, heading: `Proposal ${number}`,
      message: [`${contact ? `Hi ${contact},` : "Hello,"}`, note || `Thank you for the opportunity. Your proposal for ${title} is ready. You can read it and approve it online with the button below.`].join("\n\n"),
      details: [["Project", title], ["Proposal", number], ...(pricing ? [["Total", money(pricing.total)] as [string, string]] : []), ...(pricing && pricing.deposit > 0 ? [["Deposit at approval", money(pricing.deposit)] as [string, string]] : [])],
      button: { label: "Review and approve", url },
      footer: `This private link is for ${to.join(", ")} and works for 60 days. Reply to this email with any questions for ${company}.`,
    });
    const resendId = await sendEmail({
      to, subject, html, text, fromName: company, replyTo: settings.email || auth.user.email,
      idempotencyKey: `proposal-email/${projectId}/${requestId}`, tags: [{ name: "kind", value: "proposal" }],
    });
    await logEmail(auth.db, { organizationId: project.organizationId, kind: "PROPOSAL", projectId, recipients: to, subject, resendId, sentBy: auth.user.email });
    return Response.json({ ok: true, url, history: await emailHistory(auth.db, { projectId }) });
  } catch (error) { return emailApiError(error); }
}
