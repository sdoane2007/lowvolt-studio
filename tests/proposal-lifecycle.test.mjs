import assert from 'node:assert/strict';
import test from 'node:test';
import { allowedActions, cleanPricingSnapshot, cleanStatus, displayNumber, formatDocumentNumber, isLocked, nextStatus, summarizeProposals } from '../app/lib/proposal-lifecycle.ts';

test('proposal numbers are sequential per year and revisions add a suffix', () => {
  assert.equal(formatDocumentNumber('P', 2026, 1), 'P-2026-0001');
  assert.equal(formatDocumentNumber('S', 2027, 42), 'S-2027-0042');
  assert.equal(formatDocumentNumber('P', 2026, 12345), 'P-2026-12345');
  assert.equal(displayNumber('P-2026-0007', 0), 'P-2026-0007');
  assert.equal(displayNumber('P-2026-0007', 2), 'P-2026-0007-R2');
});

test('status moves draft → sent → approved or declined, and only drafts are editable', () => {
  assert.equal(nextStatus('DRAFT', 'send'), 'SENT');
  assert.equal(nextStatus('DRAFT', 'approve'), null);
  assert.equal(nextStatus('SENT', 'approve'), 'APPROVED');
  assert.equal(nextStatus('SENT', 'decline'), 'DECLINED');
  assert.equal(nextStatus('APPROVED', 'undo'), 'SENT');
  assert.equal(nextStatus('DECLINED', 'revise'), 'DRAFT');
  assert.equal(nextStatus('APPROVED', 'revise'), null);
  assert.equal(nextStatus('SENT', 'send'), null);
  assert.deepEqual(allowedActions('DRAFT'), ['send']);
  assert.deepEqual(allowedActions('SENT'), ['approve', 'decline', 'revise']);
  assert.deepEqual(allowedActions('DECLINED'), ['undo', 'revise']);
  assert.equal(isLocked('DRAFT'), false);
  for (const status of ['SENT', 'APPROVED', 'DECLINED']) assert.equal(isLocked(status), true);
  assert.equal(cleanStatus('bogus'), 'DRAFT');
  assert.equal(cleanStatus(undefined), 'DRAFT');
});

test('pricing snapshots are validated before they are frozen', () => {
  assert.equal(cleanPricingSnapshot(null), null);
  assert.equal(cleanPricingSnapshot({ total: 5 }), null);
  const snapshot = cleanPricingSnapshot({
    sections: [{ system: 'Video', lines: [{ key: 'a', name: 'Camera', detail: 'Axis P3265', description: '', quantity: 4, unitPrice: 650, extended: 2600 }, { key: 'b', name: 'Mount', quantity: 4, unitPrice: null, extended: 'x' }], materials: 2600, labor: 800, laborHours: 8, total: 3400, unpriced: 1 }],
    materials: 2600, labor: 800, adjustments: [{ label: 'Lift rental', amount: 450 }, { label: '', amount: 9 }], subtotal: 3850, taxPercent: 7, tax: 182, total: 4032, depositPercent: 50, deposit: 2016, unpriced: 1, extra: 'ignored',
  });
  assert.equal(snapshot.total, 4032);
  assert.equal(snapshot.sections[0].lines[1].unitPrice, null);
  assert.equal(snapshot.sections[0].lines[1].extended, null);
  assert.deepEqual(snapshot.adjustments, [{ label: 'Lift rental', amount: 450 }]);
  assert.equal('extra' in snapshot, false);
  assert.equal(cleanPricingSnapshot({ sections: [], total: Infinity }).total, 0);
});

test('dashboard totals count open bids and this year\'s wins', () => {
  const thisYear = Date.UTC(2026, 5, 1);
  const lastYear = Date.UTC(2025, 5, 1);
  const summary = summarizeProposals([
    { status: 'DRAFT', total: null, decidedAt: null },
    { status: 'SENT', total: 1000.105, decidedAt: null },
    { status: 'SENT', total: 2500, decidedAt: null },
    { status: 'APPROVED', total: 9000, decidedAt: thisYear },
    { status: 'APPROVED', total: 7000, decidedAt: lastYear },
    { status: 'DECLINED', total: 300, decidedAt: thisYear },
  ], 2026);
  assert.deepEqual(summary, { drafts: 1, openCount: 2, openTotal: 3500.11, wonCount: 1, wonTotal: 9000, declinedCount: 1 });
});
