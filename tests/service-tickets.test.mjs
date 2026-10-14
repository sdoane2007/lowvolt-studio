import assert from 'node:assert/strict';
import test from 'node:test';
import { canSign, cleanNewTicket, cleanParts, cleanTicketPatch, cleanTime, decodeSignature, signBlocker, statusAfter, ticketTotals, withoutPrices } from '../app/lib/service-tickets.ts';

const base = { id: 't', customerId: 'c', siteId: null, number: 'S-2026-0001', title: 'Gate reader down', problem: '', deviceLabel: '', status: 'OPEN', priority: 'NORMAL', billing: 'BILLABLE', scheduledDate: null, techEmails: [], resolution: '', parts: [{ id: 'p1', name: 'Reader', qty: 1, unitPrice: 250 }], time: [], tripCharge: 95, laborRate: 110, returnReason: '', returnDate: null, returnTrips: 0, createdBy: 'a', createdAt: 1, updatedAt: 1, completedAt: null, signedAt: null };
const members = ['office@shop.com', 'tech@shop.com'];

test('new tickets need a title and customer; technicians cannot assign crew or billing', () => {
  assert.match(cleanNewTicket({ customerId: 'c' }, { office: true, memberEmails: members }).error, /problem/);
  assert.match(cleanNewTicket({ title: 'x' }, { office: true, memberEmails: members }).error, /customer/);
  const tech = cleanNewTicket({ title: ' Camera  offline ', customerId: 'c', billing: 'WARRANTY', techEmails: ['tech@shop.com'], priority: 'HIGH' }, { office: false, memberEmails: members });
  assert.equal(tech.title, 'Camera offline'); assert.equal(tech.billing, 'BILLABLE'); assert.deepEqual(tech.techEmails, []); assert.equal(tech.priority, 'HIGH');
  assert.match(cleanNewTicket({ title: 'x', customerId: 'c', techEmails: ['who@x.com'] }, { office: true, memberEmails: members }).error, /not in this workspace/);
});

test('technicians keep stored prices and cannot touch office fields', () => {
  const parts = cleanParts([{ id: 'p1', name: 'Reader', qty: 2, unitPrice: 1 }, { name: 'Wire', qty: 0, unitPrice: 50 }, { name: '' }], { office: false, current: base.parts });
  assert.deepEqual(parts.map(part => [part.name, part.qty, part.unitPrice]), [['Reader', 2, 250], ['Wire', 1, null]]);
  assert.equal(cleanParts([{ id: 'p1', name: 'Reader', qty: 1, unitPrice: '$300' }], { office: true, current: base.parts })[0].unitPrice, 300);
  assert.match(cleanTicketPatch({ tripCharge: 0 }, { office: false, memberEmails: members, current: base }).error, /Only the office/);
  assert.deepEqual(cleanTicketPatch({ status: 'IN_PROGRESS', resolution: ' Replaced reader \r\n' }, { office: false, memberEmails: members, current: base }), { status: 'IN_PROGRESS', resolution: 'Replaced reader' });
});

test('a return trip needs a reason; signed tickets are locked', () => {
  assert.match(cleanTicketPatch({ status: 'RETURN_TRIP' }, { office: false, memberEmails: members, current: base }).error, /return trip/);
  assert.deepEqual(cleanTicketPatch({ status: 'RETURN_TRIP', returnReason: 'Need part', returnDate: '2026-10-20' }, { office: false, memberEmails: members, current: base }), { status: 'RETURN_TRIP', returnReason: 'Need part', returnDate: '2026-10-20' });
  assert.match(cleanTicketPatch({ resolution: 'x' }, { office: true, memberEmails: members, current: { ...base, signedAt: 5 } }).error, /locked/);
  assert.equal(statusAfter(base, { scheduledDate: '2026-10-20' }), 'SCHEDULED');
  assert.equal(statusAfter({ ...base, status: 'IN_PROGRESS' }, { scheduledDate: '2026-10-20' }), 'IN_PROGRESS');
});

test('sign-off needs Completed plus notes, once', () => {
  assert.equal(canSign(base), false);
  assert.equal(canSign({ ...base, status: 'COMPLETED' }), false);
  assert.match(signBlocker({ ...base, status: 'COMPLETED' }), /what was done/);
  assert.equal(canSign({ ...base, status: 'COMPLETED', resolution: 'Fixed' }), true);
  assert.equal(canSign({ ...base, status: 'COMPLETED', resolution: 'Fixed', signedAt: 9 }), false);
  assert.match(signBlocker({ ...base, status: 'RETURN_TRIP', resolution: 'Partly' }), /Completed/);
});

test('charges add parts, labor and trip; warranty bills nothing; techs never see prices', () => {
  const ticket = { ...base, parts: [...base.parts, { id: 'p2', name: 'Wire', qty: 2, unitPrice: null }], time: cleanTime([{ date: '2026-10-14', tech: 'Sam', hours: 1.5 }, { date: 'bad', hours: 2 }]) };
  assert.deepEqual(ticketTotals(ticket), { parts: 250, hours: 1.5, labor: 165, trip: 95, total: 510, billed: 510, unpriced: 1 });
  assert.equal(ticketTotals({ ...ticket, billing: 'WARRANTY' }).billed, 0);
  const hidden = withoutPrices(ticket);
  assert.equal(hidden.parts[0].unitPrice, null); assert.equal(hidden.tripCharge, null); assert.equal(hidden.laborRate, null);
});

test('signatures must be real PNG data', () => {
  assert.equal(decodeSignature('data:image/jpeg;base64,AAAA'), null);
  assert.equal(decodeSignature('data:image/png;base64,' + Buffer.from('not a png'.repeat(20)).toString('base64')), null);
  const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), Buffer.alloc(200)]);
  assert.equal(decodeSignature('data:image/png;base64,' + png.toString('base64')).length, 208);
});
