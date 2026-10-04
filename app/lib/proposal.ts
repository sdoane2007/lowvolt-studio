// Proposal content, totals, and billing schedules. Framework-free so it can be unit tested in Node.
import { parseAmount, roundMoney, type EstimateLine } from "./price-book";

export type ProposalStatus = "DRAFT" | "SENT" | "ACCEPTED" | "DECLINED";
export const PROPOSAL_STATUSES: { id: ProposalStatus; label: string }[] = [
  { id: "DRAFT", label: "Draft" }, { id: "SENT", label: "Sent" }, { id: "ACCEPTED", label: "Accepted" }, { id: "DECLINED", label: "Declined" },
];
export const isProposalStatus = (value: unknown): value is ProposalStatus => PROPOSAL_STATUSES.some(status => status.id === value);

export type ProposalLine = {
  id: string;
  section: string;
  partNumber: string;
  manufacturer: string;
  model: string;
  description: string;
  quantity: number;
  unit: string;
  /** Internal only — never printed on the customer proposal. */
  unitCost: number | null;
  unitSell: number | null;
  /** Install hours per unit, used to suggest the project labor total. Internal only. */
  laborHours: number | null;
  taxable: boolean;
};

export type BillingMethod = "COMPLETION" | "UPFRONT" | "DEPOSIT" | "PROGRESS";
export const BILLING_METHODS: { id: BillingMethod; label: string; description: string }[] = [
  { id: "COMPLETION", label: "100% on completion", description: "One invoice when the work is complete." },
  { id: "UPFRONT", label: "100% on acceptance", description: "Full payment due when the proposal is accepted." },
  { id: "DEPOSIT", label: "Deposit + balance", description: "A deposit on acceptance and the balance on completion." },
  { id: "PROGRESS", label: "Progress billing", description: "Invoice by milestone percentages that total 100%." },
];
export type Milestone = { label: string; percent: number };
export type Billing = { method: BillingMethod; depositPercent: number; milestones: Milestone[]; netDays: number | null };

export type ProposalContent = {
  lines: ProposalLine[];
  laborHours: number;
  laborRate: number;
  laborDescription: string;
  taxPercent: number;
  taxLabor: boolean;
  billing: Billing;
  scopeOfWork: string;
  exclusions: string;
  terms: string;
};

export const DEFAULT_LABOR_DESCRIPTION = "Project labor: installation, termination, programming, testing, and system turnover";
export const DEFAULT_EXCLUSIONS = "Line-voltage electrical work, conduit, core drilling, patching and painting, permits and fees, and after-hours work unless listed above.";
export const DEFAULT_TERMS = "Pricing is valid for 30 days. Materials remain the property of the contractor until paid in full. Changes to the scope of work will be quoted separately by change order. Equipment carries manufacturer warranty; workmanship is warranted for one year from completion.";
export const DEFAULT_MILESTONES: Milestone[] = [{ label: "Deposit on acceptance", percent: 50 }, { label: "Rough-in complete", percent: 25 }, { label: "Final completion", percent: 25 }];

const text = (value: unknown, max: number) => typeof value === "string" ? value.trim().replace(/[ \t]+/g, " ").slice(0, max) : typeof value === "number" && Number.isFinite(value) ? String(value) : "";
const longText = (value: unknown, max: number) => typeof value === "string" ? value.replace(/\r\n?/g, "\n").slice(0, max) : "";
const amount = (value: unknown, max: number, fallback = 0) => parseAmount(value, max) ?? fallback;
const percent = (value: unknown) => Math.round(amount(value, 100) * 100) / 100;
const newId = () => typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : Math.random().toString(36).slice(2);

export function cleanLine(raw: Record<string, unknown>): ProposalLine | null {
  const line: ProposalLine = {
    id: text(raw.id, 64) || newId(),
    section: text(raw.section, 60),
    partNumber: text(raw.partNumber, 80),
    manufacturer: text(raw.manufacturer, 80),
    model: text(raw.model, 120),
    description: text(raw.description, 400),
    quantity: amount(raw.quantity, 1_000_000),
    unit: text(raw.unit, 20) || "ea",
    unitCost: parseAmount(raw.unitCost),
    unitSell: parseAmount(raw.unitSell),
    laborHours: parseAmount(raw.laborHours, 10_000),
    taxable: raw.taxable !== false,
  };
  return line.partNumber || line.model || line.description ? line : null;
}

export function cleanBilling(raw: unknown): Billing {
  const input = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
  const method = BILLING_METHODS.some(item => item.id === input.method) ? input.method as BillingMethod : "COMPLETION";
  const milestones = Array.isArray(input.milestones)
    ? input.milestones.slice(0, 20).map(item => item && typeof item === "object" ? { label: text((item as Milestone).label, 80), percent: percent((item as Milestone).percent) } : null).filter((item): item is Milestone => Boolean(item))
    : DEFAULT_MILESTONES;
  const netDays = input.netDays == null || input.netDays === "" ? null : Math.round(amount(input.netDays, 365));
  return { method, depositPercent: input.depositPercent == null ? 50 : percent(input.depositPercent), milestones, netDays };
}

export function cleanProposalContent(raw: unknown): ProposalContent {
  const input = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
  return {
    lines: (Array.isArray(input.lines) ? input.lines : []).slice(0, 2000).map(line => line && typeof line === "object" ? cleanLine(line as Record<string, unknown>) : null).filter((line): line is ProposalLine => Boolean(line)),
    laborHours: Math.round(amount(input.laborHours, 100_000) * 100) / 100,
    laborRate: amount(input.laborRate, 10_000),
    laborDescription: text(input.laborDescription, 300) || DEFAULT_LABOR_DESCRIPTION,
    taxPercent: Math.round(amount(input.taxPercent, 30) * 1000) / 1000,
    taxLabor: input.taxLabor === true,
    billing: cleanBilling(input.billing),
    scopeOfWork: longText(input.scopeOfWork, 50_000),
    exclusions: longText(input.exclusions ?? DEFAULT_EXCLUSIONS, 20_000),
    terms: longText(input.terms ?? DEFAULT_TERMS, 20_000),
  };
}

export const lineTotal = (line: Pick<ProposalLine, "quantity" | "unitSell">) => roundMoney(line.quantity * (line.unitSell ?? 0));

export type ProposalTotals = { materials: number; materialCost: number; labor: number; tax: number; subtotal: number; total: number; grossProfit: number; marginPercent: number | null; partLaborHours: number; unpricedLines: number; uncostedLines: number };

/** Customer total = materials + project labor + tax. Gross profit treats labor as fully billable (labor cost is not tracked yet). */
export function proposalTotals(content: ProposalContent): ProposalTotals {
  const materials = roundMoney(content.lines.reduce((sum, line) => sum + lineTotal(line), 0));
  const materialCost = roundMoney(content.lines.reduce((sum, line) => sum + line.quantity * (line.unitCost ?? 0), 0));
  const taxableMaterials = content.lines.filter(line => line.taxable).reduce((sum, line) => sum + lineTotal(line), 0);
  const labor = roundMoney(content.laborHours * content.laborRate);
  const tax = roundMoney((taxableMaterials + (content.taxLabor ? labor : 0)) * content.taxPercent / 100);
  const subtotal = roundMoney(materials + labor);
  const total = roundMoney(subtotal + tax);
  const grossProfit = roundMoney(materials - materialCost + labor);
  return {
    materials, materialCost, labor, tax, subtotal, total, grossProfit,
    marginPercent: subtotal > 0 ? Math.round(grossProfit / subtotal * 1000) / 10 : null,
    partLaborHours: Math.round(content.lines.reduce((sum, line) => sum + line.quantity * (line.laborHours ?? 0), 0) * 100) / 100,
    unpricedLines: content.lines.filter(line => line.unitSell == null).length,
    uncostedLines: content.lines.filter(line => line.unitCost == null).length,
  };
}

export type ScheduleRow = { label: string; percent: number; amount: number };

/** Splits the total by billing method. The last row absorbs rounding so the rows always add up to the total. */
export function billingSchedule(billing: Billing, total: number): ScheduleRow[] {
  const rows: Milestone[] = billing.method === "UPFRONT" ? [{ label: "Due on acceptance", percent: 100 }]
    : billing.method === "DEPOSIT" ? [{ label: "Deposit due on acceptance", percent: billing.depositPercent }, { label: "Balance due on completion", percent: roundMoney(100 - billing.depositPercent) }]
    : billing.method === "PROGRESS" ? billing.milestones
    : [{ label: "Due on completion", percent: 100 }];
  let remaining = total;
  return rows.map((row, index) => {
    const value = index === rows.length - 1 ? roundMoney(remaining) : roundMoney(total * row.percent / 100);
    remaining -= value;
    return { label: row.label || `Payment ${index + 1}`, percent: row.percent, amount: value };
  });
}

export function billingError(billing: Billing): string | null {
  if (billing.method === "DEPOSIT" && (billing.depositPercent <= 0 || billing.depositPercent >= 100)) return "Enter a deposit between 1% and 99%.";
  if (billing.method === "PROGRESS") {
    if (!billing.milestones.length) return "Add at least one billing milestone.";
    const sum = Math.round(billing.milestones.reduce((total, item) => total + item.percent, 0) * 100) / 100;
    if (sum !== 100) return `Milestones total ${sum}%; they must total 100%.`;
  }
  return null;
}

export function billingSummary(billing: Billing) {
  const method = BILLING_METHODS.find(item => item.id === billing.method)!;
  const label = billing.method === "DEPOSIT" ? `${billing.depositPercent}% deposit, balance on completion` : method.label;
  return billing.netDays ? `${label} · Invoices due net ${billing.netDays} days` : label;
}

/** Turns priced takeoff rows into proposal lines, carrying price book cost/sell/labor so the proposal is a snapshot. */
export function linesFromEstimate(lines: EstimateLine[]): ProposalLine[] {
  return lines.map(line => {
    const specified = (value: string) => value === "Not specified" ? "" : value;
    const item = line.item;
    return {
      id: newId(),
      section: line.system,
      partNumber: item?.partNumber || "",
      manufacturer: item?.manufacturer || specified(line.manufacturer),
      model: item?.model || specified(line.model),
      description: item?.description || line.device,
      quantity: line.count,
      unit: item?.unit || "ea",
      unitCost: line.unitCost,
      unitSell: line.unitSell,
      laborHours: line.laborHours,
      taxable: true,
    };
  });
}

export const formatProposalNumber = (number: number) => `P-${String(number).padStart(4, "0")}`;
