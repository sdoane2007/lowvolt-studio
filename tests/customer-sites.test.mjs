import assert from 'node:assert/strict';
import test from 'node:test';
import { cleanSite, findSite, siteKey, siteLabel } from '../app/lib/customer-sites.ts';

test('a site needs a name or an address, and fields are trimmed to project limits', () => {
  assert.equal(cleanSite({}), null);
  assert.equal(cleanSite({ name: '   ', address: '' }), null);
  assert.deepEqual(cleanSite({ name: '  North   Clinic ', address: '' }), { name: 'North Clinic', address: '', contactName: '', phone: '', notes: '' });
  assert.equal(cleanSite({ address: 'x'.repeat(400) }).address.length, 220);
  assert.equal(cleanSite({ name: 'HQ', notes: 'Gate 1234\r\nPanel in IDF-2' }).notes, 'Gate 1234\nPanel in IDF-2');
});

test('sites match on name and address ignoring case and spacing, skipping archived ones', () => {
  assert.equal(siteKey('North  Clinic', ' 12 Main St '), siteKey('north clinic', '12 main st'));
  const sites = [
    { id: 'a', name: 'North Clinic', address: '12 Main St', archived: false },
    { id: 'b', name: 'Warehouse', address: '9 Dock Rd', archived: true },
  ];
  assert.equal(findSite(sites, 'NORTH clinic', '12  main st')?.id, 'a');
  assert.equal(findSite(sites, 'North Clinic', '14 Main St'), null);
  assert.equal(findSite(sites, 'Warehouse', '9 Dock Rd'), null);
  assert.equal(findSite(sites, '', ''), null);
});

test('site labels fall back to the address', () => {
  assert.equal(siteLabel({ name: 'HQ', address: '1 A St' }), 'HQ');
  assert.equal(siteLabel({ name: '', address: '1 A St' }), '1 A St');
  assert.equal(siteLabel({ name: '', address: '' }), 'Unnamed site');
});
