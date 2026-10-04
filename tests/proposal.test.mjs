import test from "node:test";
import assert from "node:assert/strict";
import { billingError, billingSchedule, billingSummary, cleanProposalContent, formatProposalNumber, linesFromEstimate, proposalTotals } from "../app/lib/proposal.ts";

const content = (extra = {}) => cleanProposalContent({
  lines: [
    { section: "Access", partNumber: "A1", description: "Reader", quantity: 3, unitCost: 200, unitSell: 300, laborHours: 1 },
    { section: "Video", model: "P3265", description: "Dome", quantity: 2, unitCost: 800, unitSell: 1000, laborHours: 2, taxable: false },
    { description: "Allowance", quantity: 1, unitSell: null },
  ],
  laborHours: 10, laborRate: 95, taxPercent: 7.5, ...extra,
});

test("content cleaning drops empty lines, clamps values, and fills defaults", () => {
  const cleaned = cleanProposalContent({ lines: [{ unitSell: 5 }, { description: "x", quantity: "-3", unitSell: "$1,000" }], laborHours: "abc", taxPercent: 99, billing: { method: "BOGUS" } });
  assert.equal(cleaned.lines.length, 1);
  assert.equal(cleaned.lines[0].quantity, 0);
  assert.equal(cleaned.lines[0].unitSell, 1000);
  assert.equal(cleaned.laborHours, 0);
  assert.equal(cleaned.taxPercent, 0);
  assert.equal(cleaned.billing.method, "COMPLETION");
  assert.ok(cleaned.terms.length > 0 && cleaned.exclusions.length > 0 && cleaned.laborDescription.length > 0);
  assert.equal(cleanProposalContent({ terms: "" }).terms, "", "a deliberately blank terms section stays blank");
});

test("totals: materials + project labor + tax on taxable materials only", () => {
  const totals = proposalTotals(content());
  assert.equal(totals.materials, 900 + 2000);
  assert.equal(totals.labor, 950);
  assert.equal(totals.tax, 67.5);
  assert.equal(totals.total, 2900 + 950 + 67.5);
  assert.equal(totals.materialCost, 600 + 1600);
  assert.equal(totals.grossProfit, 2900 - 2200 + 950);
  assert.equal(totals.partLaborHours, 3 + 4);
  assert.equal(totals.unpricedLines, 1);
  assert.equal(proposalTotals(content({ taxLabor: true })).tax, roundTo((900 + 950) * 0.075));
});
const roundTo = value => Math.round(value * 100) / 100;

test("billing schedules always add up to the total", () => {
  const total = 1000.01;
  const sum = rows => roundTo(rows.reduce((value, row) => value + row.amount, 0));
  assert.deepEqual(billingSchedule({ method: "COMPLETION", depositPercent: 50, milestones: [], netDays: null }, total).map(row => row.amount), [1000.01]);
  const deposit = billingSchedule({ method: "DEPOSIT", depositPercent: 33.33, milestones: [], netDays: null }, total);
  assert.equal(deposit.length, 2); assert.equal(deposit[0].amount, 333.3); assert.equal(sum(deposit), total);
  const progress = billingSchedule({ method: "PROGRESS", depositPercent: 0, milestones: [{ label: "A", percent: 33.33 }, { label: "B", percent: 33.33 }, { label: "", percent: 33.34 }], netDays: 30 }, total);
  assert.equal(sum(progress), total); assert.equal(progress[2].label, "Payment 3");
});

test("billing validation", () => {
  assert.equal(billingError({ method: "DEPOSIT", depositPercent: 100, milestones: [], netDays: null }) !== null, true);
  assert.equal(billingError({ method: "DEPOSIT", depositPercent: 30, milestones: [], netDays: null }), null);
  assert.match(billingError({ method: "PROGRESS", depositPercent: 0, milestones: [{ label: "A", percent: 60 }, { label: "B", percent: 30 }], netDays: null }), /90%/);
  assert.equal(billingError({ method: "PROGRESS", depositPercent: 0, milestones: [{ label: "A", percent: 33.33 }, { label: "B", percent: 66.67 }], netDays: null }), null);
  assert.match(billingSummary({ method: "DEPOSIT", depositPercent: 40, milestones: [], netDays: 15 }), /40% deposit.*net 15/);
});

test("takeoff estimate lines become proposal lines with price book details", () => {
  const item = { id: "i", partNumber: "HID-920", manufacturer: "HID", model: "Signo 20", description: "Mullion reader", unit: "ea", unitCost: 200, unitSell: 300, laborHours: 1 };
  const [priced, unpriced] = linesFromEstimate([
    { key: "a", system: "Access", device: "Card Reader", manufacturer: "HID", model: "Signo 20", count: 3, item, unitCost: 200, unitSell: 300, laborHours: 1, extCost: 600, extSell: 900, extLabor: 3 },
    { key: "b", system: "Video", device: "Fixed Dome", manufacturer: "Not specified", model: "Not specified", count: 2, item: null, unitCost: null, unitSell: null, laborHours: null, extCost: null, extSell: null, extLabor: null },
  ]);
  assert.equal(priced.partNumber, "HID-920"); assert.equal(priced.description, "Mullion reader"); assert.equal(priced.quantity, 3); assert.equal(priced.section, "Access");
  assert.equal(unpriced.model, ""); assert.equal(unpriced.description, "Fixed Dome"); assert.equal(unpriced.unitSell, null);
});

test("proposal numbers", () => { assert.equal(formatProposalNumber(7), "P-0007"); assert.equal(formatProposalNumber(12345), "P-12345"); });
