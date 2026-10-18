import { and, eq } from "drizzle-orm";
import { getDb, getRuntimeBindings } from "@/db";
import { projectProposals, proposalApprovals, shareLinks } from "@/db/schema";
import { apiError } from "@/app/lib/api";
import { emailConfigured, emailLayout, parseRecipients, sendEmail } from "@/app/lib/email";
import { appOrigin, logEmail } from "@/app/lib/email-server";
import { ensureInstallJob } from "@/app/lib/install-server";
import { loadPublicProposal, type PublicProposal } from "@/app/lib/public-proposal";
import { decodeSignature } from "@/app/lib/service-tickets";
import { cleanSignerText } from "@/app/lib/share-links";

type RouteContext = { params: Promise<{ token: string }> };

export const dynamic = "force-dynamic";

const money = (value: number) => value.toLocaleString("en-US", { style: "currency", currency: "USD" });

/**
 * The customer approves the proposal from their emailed link: `{ name, title, image, agree }`.
 * Approval moves the proposal from Sent to Approved, creates the install job, and emails the office and the customer.
 */
export async function POST(request: Request, context: RouteContext) {
  try {
    const { token } = await context.params;
    const loaded = await loadPublicProposal(token);
    if (!loaded) return Response.json({ error: "This link is not valid. Ask the contractor to send a new one." }, { status: 404 });
    const company = loaded.settings.companyName || "the contractor";
    if (loaded.view === "approved") return Response.json({ error: "This proposal is already approved." }, { status: 409 });
    if (loaded.view === "expired") return Response.json({ error: `This link has expired. Ask ${company} to send a new one.` }, { status: 410 });
    if (loaded.view !== "open") return Response.json({ error: `This proposal is no longer open for approval. Contact ${company} for the current version.` }, { status: 409 });

    const payload = await request.json() as { name?: unknown; title?: unknown; image?: unknown; agree?: unknown };
    const name = cleanSignerText(payload.name);
    const title = cleanSignerText(payload.title);
    if (!name) return Response.json({ error: "Type your full name." }, { status: 400 });
    if (payload.agree !== true) return Response.json({ error: "Check the box to accept the proposal and its terms." }, { status: 400 });
    const bytes = decodeSignature(payload.image);
    if (!bytes) return Response.json({ error: "The signature could not be read. Clear it and sign again." }, { status: 400 });

    const bindings = await getRuntimeBindings();
    const db = getDb(bindings.DB);
    const now = Date.now();
    const id = crypto.randomUUID();
    const storageKey = `workspaces/${loaded.organizationId}/proposals/${loaded.projectId}/approval-r${loaded.revision}-${id}.png`;
    await bindings.BUCKET.put(storageKey, bytes, { httpMetadata: { contentType: "image/png" }, customMetadata: { projectId: loaded.projectId, signerName: name } });
    // Conditional on still being the sent revision, so a double tap or an office change at the same moment cannot approve twice.
    const approved = await db.update(projectProposals).set({ status: "APPROVED", decidedAt: now, updatedAt: now })
      .where(and(eq(projectProposals.projectId, loaded.projectId), eq(projectProposals.status, "SENT"), eq(projectProposals.revision, loaded.revision)))
      .returning({ projectId: projectProposals.projectId });
    if (!approved.length) { await bindings.BUCKET.delete(storageKey); return Response.json({ error: "This proposal just changed. Reload the page." }, { status: 409 }); }
    try {
      await db.insert(proposalApprovals).values({
        id, projectId: loaded.projectId, revision: loaded.revision, signerName: name, signerTitle: title, storageKey, signedAt: now, tokenHash: loaded.tokenHash,
        ipAddress: (request.headers.get("cf-connecting-ip") || "").slice(0, 64), userAgent: (request.headers.get("user-agent") || "").slice(0, 300),
      });
    } catch (error) {
      await db.update(projectProposals).set({ status: "SENT", decidedAt: null }).where(eq(projectProposals.projectId, loaded.projectId));
      await bindings.BUCKET.delete(storageKey);
      throw error;
    }
    await db.update(shareLinks).set({ viewedAt: now }).where(eq(shareLinks.tokenHash, loaded.tokenHash));
    // The approval is recorded either way; if the job cannot be made right now the office sees an approved proposal and can open it.
    const job = await ensureInstallJob(db, { projectId: loaded.projectId, organizationId: loaded.organizationId, createdBy: loaded.createdBy, proposalRevision: loaded.revision })
      .then(result => result.job).catch(error => { console.error("Install job after online approval failed.", error); return null; });
    await notify(db, request, loaded, { name, title, signedAt: now, installNumber: job?.number || "" });
    return Response.json({ ok: true, signedAt: now }, { status: 201 });
  } catch (error) { return apiError(error); }
}

/** Emails the office and a copy to the customer. Approval already happened, so an email problem is logged, not shown. */
async function notify(db: ReturnType<typeof getDb>, request: Request, loaded: PublicProposal, signed: { name: string; title: string; signedAt: number; installNumber: string }) {
  if (!emailConfigured()) return;
  const { settings, proposal, pricing } = loaded;
  const company = settings.companyName || "Your contractor";
  const when = new Date(signed.signedAt).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short", timeZone: process.env.TIME_ZONE?.trim() || "America/Chicago" });
  const signer = [signed.name, signed.title].filter(Boolean).join(", ");
  const details: [string, string][] = [["Project", proposal.title], ["Proposal", proposal.number], ["Total", money(pricing.total)], ["Signed by", signer], ["Signed", when]];
  const sends: { to: string[] | null; kind: string; subject: string; heading: string; message: string; button?: { label: string; url: string }; replyTo: string }[] = [
    {
      to: parseRecipients([...new Set([loaded.createdBy, settings.email].filter(Boolean))]), kind: "PROPOSAL_APPROVED_OFFICE",
      subject: `Approved: proposal ${proposal.number} (${proposal.title})`, heading: "Proposal approved online",
      message: `${signer} approved proposal ${proposal.number} for ${proposal.clientName || proposal.title}. ${signed.installNumber ? `Install job ${signed.installNumber} was created and is ready to schedule.` : "Open the job to set up the install."}`,
      button: { label: "Open the job", url: `${appOrigin(request)}/projects/${loaded.projectId}` }, replyTo: loaded.createdBy,
    },
    {
      to: parseRecipients(loaded.recipient), kind: "PROPOSAL_APPROVED_CUSTOMER",
      subject: `You approved proposal ${proposal.number} from ${company}`, heading: "Thank you, your approval is in",
      message: `This confirms that ${signer} approved proposal ${proposal.number} for ${proposal.title}. ${company} will be in touch to schedule the work.${pricing.deposit > 0 ? ` A deposit of ${money(pricing.deposit)} is due at approval.` : ""}`,
      replyTo: settings.email || loaded.createdBy,
    },
  ];
  for (const send of sends) {
    if (!send.to) continue;
    try {
      const { html, text } = emailLayout({ company, accent: settings.accentColor, heading: send.heading, message: send.message, details, button: send.button });
      const resendId = await sendEmail({ to: send.to, subject: send.subject, html, text, fromName: company, replyTo: send.replyTo, idempotencyKey: `${send.kind}/${loaded.projectId}/r${loaded.revision}`, tags: [{ name: "kind", value: send.kind.toLowerCase() }] });
      await logEmail(db, { organizationId: loaded.organizationId, kind: send.kind, projectId: loaded.projectId, recipients: send.to, subject: send.subject, resendId, sentBy: null });
    } catch (error) { console.error("Approval email failed.", error); }
  }
}
