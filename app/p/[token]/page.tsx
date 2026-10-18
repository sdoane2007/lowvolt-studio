import type { Metadata } from "next";
import { and, eq, isNull } from "drizzle-orm";
import { getDb, getRuntimeBindings } from "@/db";
import { shareLinks } from "@/db/schema";
import { loadPublicProposal } from "@/app/lib/public-proposal";
import { addDays, formatLongDate } from "@/app/lib/proposal";
import { ProposalDocument } from "@/app/projects/[projectId]/proposal/proposal-document";
import { ApproveProposal, PrintButton } from "./approve-client";
import styles from "./public.module.css";

export const dynamic = "force-dynamic";

type PageProps = { params: Promise<{ token: string }> };

// Private links stay out of search engines and are not passed on to other sites in the Referer header.
export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { token } = await params;
  const loaded = await loadPublicProposal(token).catch(() => null);
  const title = loaded ? `Proposal ${loaded.proposal.number} · ${loaded.settings.companyName || "Proposal"}` : "Proposal";
  return { title: { absolute: title }, robots: { index: false, follow: false }, referrer: "no-referrer" };
}

const money = (value: number) => value.toLocaleString("en-US", { style: "currency", currency: "USD" });
const longStamp = (value: number) => new Date(value).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });

/** What a customer sees when they open the link in their proposal email. No sign-in. */
export default async function PublicProposalPage({ params }: PageProps) {
  const { token } = await params;
  const loaded = await loadPublicProposal(token);
  if (!loaded) return <main className={styles.shell}><div className={styles.message}><h1>This link is not available</h1><p>It may have been mistyped or replaced. Ask your contractor to send the proposal again.</p></div></main>;

  const { settings, proposal, pricing, view } = loaded;
  const company = settings.companyName || "Your contractor";
  const contact = [settings.phone, settings.email].filter(Boolean).join(" · ");
  if (view === "replaced" || view === "closed") {
    return <main className={styles.shell}><div className={styles.message}>
      <p className={styles.kicker}>{company}</p>
      <h1>{view === "replaced" ? "This proposal has been updated" : "This proposal is no longer open"}</h1>
      <p>{view === "replaced" ? `${company} has made a newer version of proposal ${proposal.number}. Ask them to send you the latest one.` : `Proposal ${proposal.number} can no longer be approved online. Contact ${company} with any questions.`}</p>
      {contact && <p className={styles.contact}>{contact}</p>}
    </div></main>;
  }

  // First open is recorded so the office can see the customer looked at it.
  const db = getDb((await getRuntimeBindings()).DB);
  await db.update(shareLinks).set({ viewedAt: Date.now() }).where(and(eq(shareLinks.tokenHash, loaded.tokenHash), isNull(shareLinks.viewedAt))).catch(() => undefined);

  const logoUrl = loaded.hasLogo ? `/api/p/${token}/logo?v=${loaded.logoVersion}` : null;
  const acceptance = loaded.approval ? { ...loaded.approval, imageUrl: `/api/p/${token}/signature?v=${loaded.approval.signedAt}` } : null;
  const validUntil = formatLongDate(addDays(proposal.date, proposal.validDays));

  return <main className={styles.shell}>
    <div className={styles.topbar}>
      <div><p className={styles.kicker}>Proposal from {company}</p><h1>{proposal.title}</h1><p className={styles.meta}>{proposal.number} · {money(pricing.total)}{view === "open" ? ` · Valid until ${validUntil}` : ""}</p></div>
      <div className={styles.topActions}>
        {view === "open" && <a className="action-button" href="#approve">Approve</a>}
        <PrintButton label="Print / Save PDF" />
      </div>
    </div>
    {view === "approved" && <div className={styles.approvedBanner} role="status">Approved{acceptance ? ` by ${acceptance.signerName} on ${longStamp(acceptance.signedAt)}` : ""}. Thank you! {company} will be in touch to schedule the work.</div>}
    {view === "expired" && <div className={styles.expiredBanner} role="status">This link has expired, so it can no longer be approved online. Contact {company}{contact ? ` (${contact})` : ""} for a new link.</div>}

    <div className={styles.paper}><ProposalDocument proposal={proposal} settings={settings} pricing={pricing} logoUrl={logoUrl} acceptance={acceptance} /></div>

    {view === "open" && <section id="approve" className={styles.approveCard}>
      <h2>Approve this proposal</h2>
      <p>Signing approves proposal <strong>{proposal.number}</strong> for <strong>{money(pricing.total)}</strong>{pricing.deposit > 0 ? `, with a ${money(pricing.deposit)} deposit due at approval` : ""}, including the scope, exclusions, and terms above, and authorizes {company} to proceed.</p>
      <ApproveProposal token={token} defaultName={proposal.clientContact.split(",")[0].trim()} company={company} />
      <p className={styles.fine}>Your name, signature, the time, and your device&apos;s network address are recorded with your approval. Questions first? Reply to the email or contact {company}{contact ? ` at ${contact}` : ""}.</p>
    </section>}
    <p className={styles.powered}>Sent with LowVolt Studio</p>
  </main>;
}
