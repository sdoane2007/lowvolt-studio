// Customer proposal logic shared by the proposal API and the proposal page.
// Kept free of framework imports so it can be unit tested directly in Node.
import { roundMoney, type Estimate, type EstimateLine } from "./price-book";

export const PRICING_STYLES = ["itemized", "bySystem", "lumpSum"] as const;
export type PricingStyle = (typeof PRICING_STYLES)[number];
export const PRICING_STYLE_LABELS: Record<PricingStyle, string> = {
  itemized: "Itemized (qty, unit price, extended)",
  bySystem: "Priced by system (quantities only)",
  lumpSum: "Lump sum (one project total)",
};

/** Workspace-wide proposal defaults: company identity plus boilerplate reused on every proposal. */
export type ProposalSettings = {
  companyName: string;
  address: string;
  phone: string;
  email: string;
  website: string;
  license: string;
  accentColor: string;
  intro: string;
  exclusions: string;
  terms: string;
  validDays: number;
  depositPercent: number | null;
  taxPercent: number | null;
  signerName: string;
  signerTitle: string;
};

export type ProposalAdjustment = { label: string; amount: number };

/** One project's proposal. Pricing is not stored; it is rebuilt from the live takeoff estimate. */
export type Proposal = {
  number: string;
  title: string;
  date: string;
  validDays: number;
  clientName: string;
  clientContact: string;
  clientEmail: string;
  clientPhone: string;
  clientAddress: string;
  siteName: string;
  siteAddress: string;
  intro: string;
  scope: string;
  exclusions: string;
  terms: string;
  pricingStyle: PricingStyle;
  showModels: boolean;
  includeLabor: boolean;
  taxPercent: number | null;
  depositPercent: number | null;
  adjustments: ProposalAdjustment[];
  signerName: string;
  signerTitle: string;
  updatedAt: number;
  updatedBy: string;
};

const LIMITS = { short: 120, line: 240, block: 20_000 } as const;
const text = (value: unknown, max: number) => typeof value === "string" ? value.replace(/\r\n?/g, "\n").trim().slice(0, max) : "";
const line = (value: unknown, max: number) => text(value, max).replace(/\s+/g, " ");
const percent = (value: unknown): number | null => {
  if (value === null || value === undefined || value === "") return null;
  const number = typeof value === "number" ? value : Number(String(value).replace(/[%\s]/g, ""));
  return Number.isFinite(number) && number >= 0 && number <= 100 ? Math.round(number * 1000) / 1000 : null;
};
const days = (value: unknown, fallback: number) => {
  const number = typeof value === "number" ? value : Number(value);
  return Number.isInteger(number) && number >= 1 && number <= 365 ? number : fallback;
};
const color = (value: unknown) => typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value.trim()) ? value.trim().toLowerCase() : DEFAULT_ACCENT;
const isoDate = (value: unknown) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) ? value : today();
const money = (value: unknown): number | null => {
  const number = typeof value === "number" ? value : Number(String(value ?? "").replace(/[$,\s]/g, ""));
  return Number.isFinite(number) && Math.abs(number) <= 10_000_000 ? roundMoney(number) : null;
};

export const DEFAULT_ACCENT = "#0a3153";
export function today() { return new Date().toISOString().slice(0, 10); }

export const DEFAULT_EXCLUSIONS = [
  "- 120VAC power, dedicated circuits, and electrical permits unless listed above.",
  "- Conduit, core drilling, trenching, and fire-stopping unless listed above.",
  "- Patching, painting, and ceiling tile replacement.",
  "- Customer-furnished network, internet service, and IT configuration beyond the equipment listed.",
  "- Lift or scaffold rental unless listed above.",
  "- Work performed outside normal business hours (Monday–Friday, 7:00 AM–4:00 PM).",
  "- Any item not specifically listed in this proposal.",
].join("\n");

export const DEFAULT_TERMS = [
  "- A deposit is due upon acceptance. The remaining balance is due upon completion.",
  "- Equipment is covered by the manufacturer's warranty. Workmanship is warranted for one (1) year from completion.",
  "- Changes to the scope of work will be documented as change orders and billed at current rates.",
  "- Title to equipment remains with the contractor until paid in full.",
  "- Pricing is based on the quantities and conditions described in this proposal.",
].join("\n");

export function defaultSettings(companyName = ""): ProposalSettings {
  return {
    companyName: line(companyName, LIMITS.short), address: "", phone: "", email: "", website: "", license: "", accentColor: DEFAULT_ACCENT,
    intro: "", exclusions: DEFAULT_EXCLUSIONS, terms: DEFAULT_TERMS, validDays: 30, depositPercent: 50, taxPercent: null, signerName: "", signerTitle: "",
  };
}

export function cleanSettings(raw: unknown, companyName = ""): ProposalSettings {
  const input = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
  const base = defaultSettings(companyName);
  return {
    companyName: line(input.companyName, LIMITS.short) || base.companyName,
    address: text(input.address, LIMITS.line),
    phone: line(input.phone, 40),
    email: line(input.email, LIMITS.short),
    website: line(input.website, LIMITS.short),
    license: line(input.license, LIMITS.line),
    accentColor: color(input.accentColor),
    intro: text(input.intro, LIMITS.block),
    exclusions: "exclusions" in input ? text(input.exclusions, LIMITS.block) : base.exclusions,
    terms: "terms" in input ? text(input.terms, LIMITS.block) : base.terms,
    validDays: days(input.validDays, base.validDays),
    depositPercent: "depositPercent" in input ? percent(input.depositPercent) : base.depositPercent,
    taxPercent: percent(input.taxPercent),
    signerName: line(input.signerName, LIMITS.short),
    signerTitle: line(input.signerTitle, LIMITS.short),
  };
}

/** The customer a project is filed under; fills the proposal's client block. */
export type ProposalCustomer = { name: string; contactName: string; email: string; phone: string; address: string };
type ProjectInfo = { id: string; name: string; siteName: string; address: string; companyName: string; customer?: ProposalCustomer | null };

export function proposalNumber(projectId: string, date = today()) {
  return `P-${date.replace(/-/g, "").slice(2)}-${projectId.replace(/[^a-z0-9]/gi, "").slice(0, 4).toUpperCase()}`;
}

/** Fills placeholders such as {client} and {site} in workspace boilerplate. */
export function fillPlaceholders(template: string, values: { company: string; client: string; site: string; project: string }) {
  return template.replace(/\{(company|client|site|project)\}/gi, (_, key: string) => values[key.toLowerCase() as keyof typeof values] || "");
}

export function defaultScope(estimate: Pick<Estimate, "lines"> | null) {
  const systems = new Map<string, number>();
  for (const item of estimate?.lines || []) systems.set(item.system, (systems.get(item.system) || 0) + item.count);
  const bullets = [...systems.entries()].map(([system, count]) => `- ${system}: furnish, install, program, and test ${count} device${count === 1 ? "" : "s"} as shown on the project drawings.`);
  return ["Furnish, install, program, and test the following systems:", ...bullets, "- Provide system training for owner personnel and as-built documentation at completion."].join("\n");
}

export function defaultProposal(project: ProjectInfo, settings: ProposalSettings, estimate: Pick<Estimate, "lines"> | null): Proposal {
  const date = today();
  const customer = project.customer || null;
  const client = customer?.name || project.companyName || "";
  const site = project.siteName || project.name;
  const values = { company: settings.companyName, client: client || "your organization", site, project: project.name };
  const intro = settings.intro ? fillPlaceholders(settings.intro, values)
    : `Thank you for the opportunity to provide this proposal. ${settings.companyName || "We"} will furnish and install the systems described below for ${site}. Pricing reflects the equipment and quantities shown on the project drawings.`;
  return {
    number: proposalNumber(project.id, date), title: project.name, date, validDays: settings.validDays,
    clientName: client, clientContact: customer?.contactName || "", clientEmail: customer?.email || "", clientPhone: customer?.phone || "", clientAddress: customer?.address || "",
    siteName: project.siteName, siteAddress: project.address,
    intro, scope: defaultScope(estimate), exclusions: fillPlaceholders(settings.exclusions, values), terms: fillPlaceholders(settings.terms, values),
    pricingStyle: "itemized", showModels: true, includeLabor: true, taxPercent: settings.taxPercent, depositPercent: settings.depositPercent,
    adjustments: [], signerName: settings.signerName, signerTitle: settings.signerTitle, updatedAt: 0, updatedBy: "",
  };
}

export function cleanProposal(raw: unknown, fallback: Proposal): Proposal {
  const input = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
  const pick = <T>(key: string, clean: (value: unknown) => T): T => key in input ? clean(input[key]) : fallback[key as keyof Proposal] as T;
  const adjustments = Array.isArray(input.adjustments)
    ? input.adjustments.slice(0, 12).map(item => item && typeof item === "object" ? item as Record<string, unknown> : {})
      .map(item => ({ label: line(item.label, LIMITS.short), amount: money(item.amount) }))
      .filter((item): item is ProposalAdjustment => Boolean(item.label) && item.amount !== null)
    : fallback.adjustments;
  return {
    number: pick("number", value => line(value, 40)) || fallback.number,
    title: pick("title", value => line(value, LIMITS.short)) || fallback.title,
    date: pick("date", isoDate),
    validDays: pick("validDays", value => days(value, fallback.validDays)),
    clientName: pick("clientName", value => line(value, LIMITS.short)),
    clientContact: pick("clientContact", value => line(value, LIMITS.short)),
    clientEmail: pick("clientEmail", value => line(value, LIMITS.short)),
    clientPhone: pick("clientPhone", value => line(value, 40)),
    clientAddress: pick("clientAddress", value => text(value, LIMITS.line)),
    siteName: pick("siteName", value => line(value, LIMITS.short)),
    siteAddress: pick("siteAddress", value => text(value, LIMITS.line)),
    intro: pick("intro", value => text(value, LIMITS.block)),
    scope: pick("scope", value => text(value, LIMITS.block)),
    exclusions: pick("exclusions", value => text(value, LIMITS.block)),
    terms: pick("terms", value => text(value, LIMITS.block)),
    pricingStyle: pick("pricingStyle", value => PRICING_STYLES.includes(value as PricingStyle) ? value as PricingStyle : fallback.pricingStyle),
    showModels: pick("showModels", value => value !== false),
    includeLabor: pick("includeLabor", value => value !== false),
    taxPercent: pick("taxPercent", percent),
    depositPercent: pick("depositPercent", percent),
    adjustments,
    signerName: pick("signerName", value => line(value, LIMITS.short)),
    signerTitle: pick("signerTitle", value => line(value, LIMITS.short)),
    updatedAt: fallback.updatedAt,
    updatedBy: fallback.updatedBy,
  };
}

export function parseStoredJson(value: string | null | undefined): unknown {
  if (!value) return null;
  try { return JSON.parse(value); } catch { return null; }
}

// ---------- Customer-facing pricing ----------

export type ProposalLine = { key: string; name: string; detail: string; description: string; quantity: number; unitPrice: number | null; extended: number | null };
export type ProposalSection = { system: string; lines: ProposalLine[]; materials: number; labor: number; laborHours: number; total: number; unpriced: number };
export type ProposalPricing = {
  sections: ProposalSection[];
  materials: number;
  labor: number;
  adjustments: ProposalAdjustment[];
  subtotal: number;
  taxPercent: number | null;
  tax: number;
  total: number;
  depositPercent: number | null;
  deposit: number;
  unpriced: number;
};

const NOT_SPECIFIED = "Not specified";
const specified = (value: string) => value && value !== NOT_SPECIFIED ? value : "";

/** Short customer description from the price book entry; drops the duplicated name before an em dash from imported lists. */
function customerDescription(lineItem: EstimateLine) {
  const description = lineItem.item?.description || "";
  const parts = description.split(" — ");
  const body = parts.length > 1 ? parts.slice(1).join(" — ") : description;
  return body.length > 160 ? `${body.slice(0, 157).replace(/\s+\S*$/, "")}…` : body;
}

export function buildProposalPricing(estimate: Estimate, proposal: Pick<Proposal, "includeLabor" | "taxPercent" | "depositPercent" | "adjustments">, laborRate: number | null): ProposalPricing {
  const bySystem = new Map<string, ProposalSection>();
  for (const item of estimate.lines) {
    let section = bySystem.get(item.system);
    if (!section) { section = { system: item.system, lines: [], materials: 0, labor: 0, laborHours: 0, total: 0, unpriced: 0 }; bySystem.set(item.system, section); }
    const manufacturer = specified(item.manufacturer) || item.item?.manufacturer || "";
    const model = specified(item.model) || item.item?.model || item.item?.partNumber || "";
    section.lines.push({
      key: item.key,
      name: item.device,
      detail: [manufacturer, model].filter(Boolean).join(" "),
      description: customerDescription(item),
      quantity: item.count,
      unitPrice: item.unitSell,
      extended: item.extSell,
    });
    section.materials += item.extSell ?? 0;
    section.laborHours += item.extLabor ?? 0;
    if (item.unitSell == null) section.unpriced += 1;
  }
  const sections = [...bySystem.values()].map(section => {
    const materials = roundMoney(section.materials);
    const laborHours = Math.round(section.laborHours * 100) / 100;
    const labor = proposal.includeLabor ? roundMoney(laborHours * (laborRate ?? 0)) : 0;
    return { ...section, materials, laborHours, labor, total: roundMoney(materials + labor) };
  });
  const materials = roundMoney(sections.reduce((sum, section) => sum + section.materials, 0));
  const labor = roundMoney(sections.reduce((sum, section) => sum + section.labor, 0));
  const adjustmentTotal = roundMoney(proposal.adjustments.reduce((sum, item) => sum + item.amount, 0));
  const subtotal = roundMoney(materials + labor + adjustmentTotal);
  // Sales tax applies to equipment and materials only, which is the common treatment for installed low-voltage systems.
  const tax = proposal.taxPercent ? roundMoney(materials * proposal.taxPercent / 100) : 0;
  const total = roundMoney(subtotal + tax);
  const deposit = proposal.depositPercent ? roundMoney(total * proposal.depositPercent / 100) : 0;
  return { sections, materials, labor, adjustments: proposal.adjustments, subtotal, taxPercent: proposal.taxPercent, tax, total, depositPercent: proposal.depositPercent, deposit, unpriced: sections.reduce((sum, section) => sum + section.unpriced, 0) };
}

export function addDays(isoDay: string, count: number) {
  const date = new Date(`${isoDay}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + count);
  return date.toISOString().slice(0, 10);
}

export function formatLongDate(isoDay: string) {
  return new Date(`${isoDay}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });
}

/** Splits boilerplate into paragraphs and bullet lists ("- ", "• ", or "* " lines) for rendering. */
export function textBlocks(value: string): ({ kind: "p"; text: string } | { kind: "ul"; items: string[] })[] {
  const blocks: ({ kind: "p"; text: string } | { kind: "ul"; items: string[] })[] = [];
  for (const raw of value.split("\n")) {
    const lineText = raw.trim();
    const bullet = /^[-•*]\s+(.*)$/.exec(lineText);
    const last = blocks[blocks.length - 1];
    if (!lineText) { blocks.push({ kind: "p", text: "" }); continue; }
    if (bullet) { if (last?.kind === "ul") last.items.push(bullet[1]); else blocks.push({ kind: "ul", items: [bullet[1]] }); continue; }
    if (last?.kind === "p" && last.text) last.text += ` ${lineText}`; else blocks.push({ kind: "p", text: lineText });
  }
  return blocks.filter(block => block.kind === "ul" || block.text);
}
