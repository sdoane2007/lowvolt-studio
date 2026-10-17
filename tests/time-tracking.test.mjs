import assert from 'node:assert/strict';
import test from 'node:test';
import { budgetStatus, cleanEntryTimes, clockText, entryMinutes, minutesBetween, timesheetCsv, timesheetTotals, weekRange } from '../app/lib/time-tracking.ts';

const H = 3_600_000;
test('minutes are rounded, at least 1, and capped at 16 hours', () => {
  assert.equal(minutesBetween(0, 90 * 60_000 + 20_000), 90);
  assert.equal(minutesBetween(0, 10_000), 1);
  assert.equal(minutesBetween(0, 30 * H), 16 * 60);
  assert.equal(entryMinutes({ startedAt: 0, endedAt: null, minutes: 0 }, 2 * H), 120);
  assert.equal(clockText(H + 5 * 60_000 + 7_000, true), '1:05:07');
});

test('edited times must be in order, not in the future, and at most 16 hours', () => {
  const now = Date.UTC(2026, 9, 17, 20);
  assert.deepEqual(cleanEntryTimes({ startedAt: now - 3 * H, endedAt: now - H }, now), { startedAt: now - 3 * H, endedAt: now - H, minutes: 120 });
  assert.match(cleanEntryTimes({ startedAt: now - H, endedAt: now - 2 * H }, now).error, /after the start/);
  assert.match(cleanEntryTimes({ startedAt: now, endedAt: now + H }, now).error, /future/);
  assert.match(cleanEntryTimes({ startedAt: now - 20 * H, endedAt: now }, now).error, /at most 16/);
  assert.match(cleanEntryTimes({ startedAt: 'x', endedAt: now }, now).error, /start and end/);
});

test('budgets flag jobs that are close to or over their quoted hours', () => {
  assert.deepEqual(budgetStatus(30 * 60, 40), { used: 30, budget: 40, percent: 75, remaining: 10, state: 'ok' });
  assert.equal(budgetStatus(37 * 60, 40).state, 'close');
  assert.deepEqual(budgetStatus(46 * 60, 40), { used: 46, budget: 40, percent: 115, remaining: -6, state: 'over' });
  assert.equal(budgetStatus(60, null).state, 'none');
});

test('weeks run Monday to Monday', () => {
  const { start, end } = weekRange(new Date(2026, 9, 17, 15));
  assert.equal(new Date(start).getDay(), 1);
  assert.equal(new Date(start).getDate(), 12);
  assert.equal(end - start >= 7 * 24 * H - H && end - start <= 7 * 24 * H + H, true);
});

test('timesheet totals and export', () => {
  const base = { userEmail: 'sam@x', userName: 'Sam', jobType: 'SERVICE', projectId: null, ticketId: 't', jobLabel: 'Gate reader, down', jobNumber: 'S-2026-0001', customerName: 'Acme', note: '=cmd', approvedBy: null, approvedAt: null };
  const entries = [
    { ...base, id: '1', startedAt: Date.UTC(2026, 9, 13, 14), endedAt: Date.UTC(2026, 9, 13, 16, 30), minutes: 150, billable: true, payType: 'OVERTIME', status: 'APPROVED' },
    { ...base, id: '2', startedAt: Date.UTC(2026, 9, 14, 14), endedAt: null, minutes: 0, billable: false, payType: 'bogus', status: 'PENDING' },
  ];
  const [sam] = timesheetTotals(entries, Date.UTC(2026, 9, 14, 15));
  assert.deepEqual([sam.minutes, sam.approvedMinutes, sam.billableMinutes, sam.running], [210, 150, 150, true]);
  assert.deepEqual(sam.byPayType, { REGULAR: 60, OVERTIME: 150, DOUBLE: 0 });
  const lines = timesheetCsv(entries).trim().split('\r\n');
  assert.equal(lines.length, 2);
  assert.match(lines[1], /^10\/13\/2026,Sam,sam@x,Acme,"S-2026-0001 Gate reader, down",Service,.*,2\.50,Overtime,Yes,Approved,'=cmd$/);
});
