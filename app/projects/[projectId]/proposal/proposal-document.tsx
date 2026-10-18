import type { CSSProperties, ReactNode } from "react";
import { addDays, formatLongDate, textBlocks, type Proposal, type ProposalPricing, type ProposalSection, type ProposalSettings } from "@/app/lib/proposal";
import styles from "./proposal.module.css";

const money = (value: number | null) => value == null ? "—" : value.toLocaleString("en-US", { style: "currency", currency: "USD" });
const percentLabel = (value: number | null) => value == null ? "" : `${value.toLocaleString("en-US", { maximumFractionDigits: 3 })}%`;

function RichText({ value }: { value: string }) {
  return <>{textBlocks(value).map((block, index) => block.kind === "ul"
    ? <ul key={index}>{block.items.map((item, itemIndex) => <li key={itemIndex}>{item}</li>)}</ul>
    : <p key={index}>{block.text}</p>)}</>;
}

function Section({ title, children, className = "" }: { title: string; children: ReactNode; className?: string }) {
  return <section className={`${styles.docSection} ${className}`}><h2 className={styles.docHeading}>{title}</h2>{children}</section>;
}

function LineCell({ name, detail, description, showModels }: { name: string; detail: string; description: string; showModels: boolean }) {
  return <td className={styles.descCell}><strong>{name}</strong>{showModels && detail && <span className={styles.model}>{detail}</span>}{description && <span className={styles.lineDesc}>{description}</span>}</td>;
}

function PricingTable({ section, proposal }: { section: ProposalSection; proposal: Proposal }) {
  const itemized = proposal.pricingStyle === "itemized";
  const lumpSum = proposal.pricingStyle === "lumpSum";
  const showLabor = proposal.includeLabor && section.labor > 0;
  return <div className={`${styles.systemBlock} ${section.lines.length <= 8 ? styles.keepTogether : ""}`}>
    <div className={styles.systemHead}><h3>{section.system}</h3>{!lumpSum && <span>{money(section.total)}</span>}</div>
    <table className={styles.lineTable}>
      <thead><tr><th className={styles.qty}>Qty</th><th>Description</th>{itemized && <><th className={styles.num}>Unit price</th><th className={styles.num}>Amount</th></>}</tr></thead>
      <tbody>
        {section.lines.map(line => <tr key={line.key}>
          <td className={styles.qty}>{line.quantity.toLocaleString("en-US")}</td>
          <LineCell name={line.name} detail={line.detail} description={line.description} showModels={proposal.showModels} />
          {itemized && <><td className={styles.num}>{money(line.unitPrice)}</td><td className={styles.num}>{money(line.extended)}</td></>}
        </tr>)}
        {showLabor && <tr className={styles.laborRow}>
          <td className={styles.qty}>1</td>
          <td className={styles.descCell}><strong>Installation, programming &amp; testing</strong><span className={styles.lineDesc}>Labor to install, terminate, program, and test the {section.system.toLowerCase()} equipment listed above.</span></td>
          {itemized && <><td className={styles.num}>{money(section.labor)}</td><td className={styles.num}>{money(section.labor)}</td></>}
        </tr>}
      </tbody>
      {!lumpSum && <tfoot><tr><td colSpan={itemized ? 3 : 1} className={styles.subtotalLabel}>{section.system} total</td><td className={styles.num}>{money(section.total)}</td></tr></tfoot>}
    </table>
  </div>;
}

/** A customer's online approval, printed in their signature block. */
export type ProposalAcceptance = { signerName: string; signerTitle: string; signedAt: number; imageUrl: string };

export function ProposalDocument({ proposal, settings, pricing, logoUrl, acceptance }: { proposal: Proposal; settings: ProposalSettings; pricing: ProposalPricing; logoUrl: string | null; acceptance?: ProposalAcceptance | null }) {
  const accent = { "--accent": settings.accentColor } as CSSProperties;
  const validUntil = addDays(proposal.date, proposal.validDays);
  const lumpSum = proposal.pricingStyle === "lumpSum";
  const contactLine = [settings.phone, settings.email].filter(Boolean).join("  ·  ");
  const clientLines = [proposal.clientContact && `Attn: ${proposal.clientContact}`, proposal.clientAddress, proposal.clientPhone, proposal.clientEmail].filter(Boolean);
  const company = settings.companyName || "Your Company";
  return <article className={styles.document} style={accent} aria-label="Proposal preview">
    <header className={styles.letterhead}>
      <div className={styles.logoWrap}>{logoUrl
        // eslint-disable-next-line @next/next/no-img-element -- the authenticated logo route is not compatible with next/image optimization.
        ? <img src={logoUrl} alt={`${company} logo`} className={styles.logo} />
        : <span className={styles.logoText}>{company}</span>}</div>
      <div className={styles.companyBlock}>
        <strong>{company}</strong>
        {settings.address && <span className={styles.preline}>{settings.address}</span>}
        {contactLine && <span>{contactLine}</span>}
        {settings.website && <span>{settings.website}</span>}
        {settings.license && <span className={styles.license}>{settings.license}</span>}
      </div>
    </header>

    <div className={styles.titleBlock}>
      <p className={styles.kicker}>Proposal</p>
      <h1>{proposal.title || "Security Systems Proposal"}</h1>
      <dl className={styles.metaGrid}>
        <div><dt>Proposal no.</dt><dd>{proposal.number}</dd></div>
        <div><dt>Date</dt><dd>{formatLongDate(proposal.date)}</dd></div>
        <div><dt>Valid until</dt><dd>{formatLongDate(validUntil)}</dd></div>
      </dl>
    </div>

    <div className={styles.partyGrid}>
      <div className={styles.partyCard}><span className={styles.cardLabel}>Prepared for</span><strong>{proposal.clientName || "Client name"}</strong>{clientLines.map((item, index) => <span key={index} className={styles.preline}>{item}</span>)}</div>
      <div className={styles.partyCard}><span className={styles.cardLabel}>Project site</span><strong>{proposal.siteName || proposal.title}</strong>{proposal.siteAddress && <span className={styles.preline}>{proposal.siteAddress}</span>}</div>
      <div className={`${styles.partyCard} ${styles.investCard}`}><span className={styles.cardLabel}>Total investment</span><strong className={styles.investTotal}>{money(pricing.total)}</strong>{pricing.deposit > 0 && <span>{money(pricing.deposit)} deposit due at acceptance</span>}</div>
    </div>

    {proposal.intro && <Section title="Introduction"><RichText value={proposal.intro} /></Section>}
    {proposal.scope && <Section title="Scope of work"><RichText value={proposal.scope} /></Section>}

    <Section title="Investment">
      {pricing.sections.length ? pricing.sections.map(section => <PricingTable key={section.system} section={section} proposal={proposal} />)
        : <p className={styles.muted}>No devices have been placed on this project&apos;s prints yet.</p>}
      <div className={styles.totalsWrap}>
        <table className={styles.totals}>
          <tbody>
            {lumpSum ? <>
              {pricing.adjustments.map((item, index) => <tr key={index} className={styles.lumpNote}><td>{item.label}</td><td>Included</td></tr>)}
            </> : <>
              <tr><td>Equipment &amp; materials</td><td>{money(pricing.materials)}</td></tr>
              {pricing.labor > 0 && <tr><td>Installation labor</td><td>{money(pricing.labor)}</td></tr>}
              {pricing.adjustments.map((item, index) => <tr key={index}><td>{item.label}</td><td>{money(item.amount)}</td></tr>)}
              <tr className={styles.subRow}><td>Subtotal</td><td>{money(pricing.subtotal)}</td></tr>
              {pricing.tax > 0 && <tr><td>Sales tax on materials ({percentLabel(pricing.taxPercent)})</td><td>{money(pricing.tax)}</td></tr>}
            </>}
            <tr className={styles.grandRow}><td>{lumpSum ? "Project total" : "Total"}</td><td>{money(pricing.total)}</td></tr>
            {lumpSum && pricing.tax > 0 && <tr className={styles.lumpNote}><td colSpan={2}>Includes applicable sales tax on materials.</td></tr>}
            {pricing.deposit > 0 && <tr className={styles.depositRow}><td>Deposit due upon acceptance ({percentLabel(pricing.depositPercent)})</td><td>{money(pricing.deposit)}</td></tr>}
          </tbody>
        </table>
      </div>
    </Section>

    {proposal.exclusions && <Section title="Exclusions"><RichText value={proposal.exclusions} /></Section>}
    {proposal.terms && <Section title="Terms & conditions"><RichText value={proposal.terms} /></Section>}

    <Section title="Acceptance" className={styles.acceptance}>
      <p>By signing below, the parties accept this proposal, including the scope, pricing, exclusions, and terms described above, and authorize {company} to proceed with the work.</p>
      <div className={styles.signGrid}>
        {acceptance
          ? <div className={styles.signBlock}><span className={styles.cardLabel}>{proposal.clientName || "Client"}</span>
            {/* eslint-disable-next-line @next/next/no-img-element -- the signature comes from a private route. */}
            <div className={styles.signLine}><img src={acceptance.imageUrl} alt={`Signature of ${acceptance.signerName}`} className={styles.signImage} /></div><span>Signed online</span>
            <div className={styles.signPair}><div><div className={styles.signLine}>{[acceptance.signerName, acceptance.signerTitle].filter(Boolean).join(", ")}</div><span>Printed name &amp; title</span></div><div><div className={styles.signLine}>{new Date(acceptance.signedAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}</div><span>Date</span></div></div></div>
          : <div className={styles.signBlock}><span className={styles.cardLabel}>{proposal.clientName || "Client"}</span><div className={styles.signLine} /><span>Authorized signature</span><div className={styles.signPair}><div><div className={styles.signLine} /><span>Printed name &amp; title</span></div><div><div className={styles.signLine} /><span>Date</span></div></div></div>}
        <div className={styles.signBlock}><span className={styles.cardLabel}>{company}</span><div className={styles.signLine} /><span>Authorized signature</span><div className={styles.signPair}><div><div className={styles.signLine}>{[proposal.signerName, proposal.signerTitle].filter(Boolean).join(", ")}</div><span>Printed name &amp; title</span></div><div><div className={styles.signLine} /><span>Date</span></div></div></div>
      </div>
    </Section>

    <footer className={`${styles.docFooter} ${styles.noPrint}`}><span>{company}</span><span>Proposal {proposal.number}</span></footer>
  </article>;
}
