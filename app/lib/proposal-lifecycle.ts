// Proposal numbering, revisions, and send/approve status. Pure so it can be unit tested in Node.
import type { ProposalAdjustment, ProposalLine, ProposalPricing, ProposalSection } from "./proposal";

export const PROPOSAL_STATUSES = ["DRAFT", "SENT", "APPROVED", "DECLINED", "EXPIRED"] as const;
export type ProposalStatus = (typeof PROPOSAL_STATUSES)[number];
export const PROPOSAL_STATUS_LABELS: Record<ProposalStatus, string> = { DRAFT: "Draft", SENT: "Sent", APPROVED: "Approved", DECLINED: "Declined", EXPIRED: "Expired" };

/** Sent proposals with no answer, and declined ones, are archived after this many days unless the job has an install. */
export const ARCHIVE_AFTER_DAYS = 30;

export const PROPOSAL_ACTIONS = ["send", "approve", "decline", "undo", "revise"] as const;
export type ProposalAction = (typeof PROPOSAL_ACTIONS)[number];

/** Which statuses each action starts from and where it leads. Revise also bumps the revision number. */
const TRANSITIONS: Record<ProposalAction, { from: readonly ProposalStatus[]; to: ProposalStatus }> = {
  send: { from: ["DRAFT"], to: "SENT" },
  approve: { from: ["SENT"], to: "APPROVED" },
  decline: { from: ["SENT"], to: "DECLINED" },
  // Fixes a mis-click, or reopens an expired bid when the customer comes back: back to waiting on the customer.
  undo: { from: ["APPROVED", "DECLINED", "EXPIRED"], to: "SENT" },
  revise: { from: ["SENT", "DECLINED", "EXPIRED"], to: "DRAFT" },
};

export function cleanStatus(value: unknown): ProposalStatus {
  return PROPOSAL_STATUSES.includes(value as ProposalStatus) ? value as ProposalStatus : "DRAFT";
}

export function isProposalAction(value: unknown): value is ProposalAction {
  return PROPOSAL_ACTIONS.includes(value as ProposalAction);
}

/** The status an action leads to, or null when it is not allowed from the current status. */
export function nextStatus(status: ProposalStatus, action: ProposalAction): ProposalStatus | null {
  const rule = TRANSITIONS[action];
  return rule.from.includes(status) ? rule.to : null;
}

export function allowedActions(status: ProposalStatus): ProposalAction[] {
  return PROPOSAL_ACTIONS.filter(action => nextStatus(status, action) !== null);
}

/** Only drafts can be edited. Anything the customer has seen changes through a new revision. */
export function isLocked(status: ProposalStatus) { return status !== "DRAFT"; }

/** P-2026-0001 style numbers: kind letter, year, then a four-digit sequence that grows past 9999 if needed. */
export function formatDocumentNumber(kind: string, year: number, value: number) {
  return `${kind}-${year}-${String(Math.max(1, Math.floor(value))).padStart(4, "0")}`;
}

/** The number printed on the proposal. The first issue has no suffix; revisions add -R1, -R2, and so on. */
export function displayNumber(number: string, revision: number) {
  return revision > 0 ? `${number}-R${revision}` : number;
}

// ---------- Frozen pricing ----------

const finite = (value: unknown, fallback = 0) => typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= 1e9 ? value : fallback;
const nullableNumber = (value: unknown) => value === null || value === undefined ? null : typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= 1e9 ? value : null;
const str = (value: unknown, max: number) => typeof value === "string" ? value.slice(0, max) : "";
const list = (value: unknown, max: number) => Array.isArray(value) ? value.slice(0, max).map(item => item && typeof item === "object" ? item as Record<string, unknown> : {}) : [];

/** Validates a pricing snapshot sent by the proposal page before it is frozen. Returns null when it is unusable. */
export function cleanPricingSnapshot(raw: unknown): ProposalPricing | null {
  if (!raw || typeof raw !== "object") return null;
  const input = raw as Record<string, unknown>;
  if (!Array.isArray(input.sections)) return null;
  const sections: ProposalSection[] = list(input.sections, 60).map(section => ({
    system: str(section.system, 120),
    lines: list(section.lines, 500).map((item): ProposalLine => ({
      key: str(item.key, 240), name: str(item.name, 240), detail: str(item.detail, 240), description: str(item.description, 400),
      quantity: finite(item.quantity), unitPrice: nullableNumber(item.unitPrice), extended: nullableNumber(item.extended),
    })),
    materials: finite(section.materials), labor: finite(section.labor), laborHours: finite(section.laborHours), total: finite(section.total), unpriced: finite(section.unpriced),
  }));
  const adjustments: ProposalAdjustment[] = list(input.adjustments, 12).map(item => ({ label: str(item.label, 120), amount: finite(item.amount) })).filter(item => item.label);
  return {
    sections, adjustments,
    materials: finite(input.materials), labor: finite(input.labor), subtotal: finite(input.subtotal),
    taxPercent: nullableNumber(input.taxPercent), tax: finite(input.tax), total: finite(input.total),
    depositPercent: nullableNumber(input.depositPercent), deposit: finite(input.deposit), unpriced: finite(input.unpriced),
  };
}

/** A revision as shown in the history list and the dashboard. */
export type ProposalRevisionSummary = { revision: number; number: string; status: ProposalStatus; total: number | null; sentAt: number | null; decidedAt: number | null; closedAt: number | null };

/** One project's proposal as shown on the dashboard, proposals list, and job page. Total is only known once sent (frozen). */
export type ProposalSummary = { number: string; status: ProposalStatus; revision: number; total: number | null; sentAt: number | null; decidedAt: number | null; updatedAt: number };

/** Whole days since a timestamp, for "sent 4 days ago". */
export function daysSince(timestamp: number, now = Date.now()) {
  return Math.max(0, Math.floor((now - timestamp) / 86_400_000));
}

/** Dashboard totals: open bids are sent and waiting, won is approved in the given year. */
export function summarizeProposals(rows: { status: ProposalStatus; total: number | null; decidedAt: number | null }[], year = new Date().getFullYear()) {
  const summary = { drafts: 0, openCount: 0, openTotal: 0, wonCount: 0, wonTotal: 0, declinedCount: 0 };
  for (const row of rows) {
    if (row.status === "DRAFT") summary.drafts += 1;
    else if (row.status === "SENT") { summary.openCount += 1; summary.openTotal += row.total ?? 0; }
    else if (row.status === "APPROVED" && row.decidedAt && new Date(row.decidedAt).getFullYear() === year) { summary.wonCount += 1; summary.wonTotal += row.total ?? 0; }
    else if (row.status === "DECLINED") summary.declinedCount += 1;
  }
  summary.openTotal = Math.round(summary.openTotal * 100) / 100;
  summary.wonTotal = Math.round(summary.wonTotal * 100) / 100;
  return summary;
}
