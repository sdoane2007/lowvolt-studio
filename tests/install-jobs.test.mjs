import assert from 'node:assert/strict';
import test from 'node:test';
import { applyPicked, buildDeviceSchedule, cleanInstallPatch, cleanPicked, nextInstallStatus, scheduleCsv, scheduleProgress } from '../app/lib/install-jobs.ts';

const types = [{ id: 'camera', name: 'Camera', system: 'video', subtypes: [{ id: 'dome', name: 'Dome camera', manufacturer: 'Axis', model: 'P3265' }] }, { id: 'data-jack', name: 'Data jack', system: 'network', subtypes: [{ id: 'cat6', name: 'Cat6 jack' }] }];
const systems = [{ id: 'video', name: 'Video' }, { id: 'network', name: 'Network' }];

test('device schedule lists every placed device with its status, location and door', () => {
  const layout = { placements: [
    { id: 'p2', typeId: 'camera', subtypeId: 'dome', label: 'CAM-10', installStatus: 'TESTED', statusUpdatedAt: 5, statusUpdatedBy: 'tech@x', pageNumber: 2 },
    { id: 'p1', typeId: 'camera', subtypeId: 'dome', label: 'CAM-2', locationName: 'Lobby', manufacturer: 'Hanwha', model: 'XND-6080' },
    { id: 'p1', typeId: 'camera', subtypeId: 'dome', label: 'dup' },
    { id: 'p3', typeId: 'data-jack', subtypeId: 'cat6', label: 'D1', quantity: 4, doorPackageId: 'dp1' },
    { id: 'p4', label: 'no type' },
  ], doorPackages: [{ id: 'dp1', label: 'DP-1', name: 'Front door', locationName: 'Entry' }] };
  const rows = buildDeviceSchedule([{ id: 'a', name: 'First floor', mimeType: 'application/pdf', layoutJson: JSON.stringify(layout) }, { id: 'b', name: 'Bad', mimeType: 'image/png', layoutJson: '{oops' }], types, systems);
  assert.deepEqual(rows.map(row => row.label), ['CAM-2', 'D1', 'CAM-10']);
  assert.equal(rows[0].manufacturer, 'Hanwha');
  assert.equal(rows[0].location, 'Lobby');
  assert.equal(rows[0].status, 'NOT_STARTED');
  assert.equal(rows[1].quantity, 4);
  assert.equal(rows[1].door, 'DP-1 · Front door');
  assert.equal(rows[1].location, 'Entry');
  assert.equal(rows[2].status, 'TESTED');
  assert.equal(rows[2].page, 2);
  assert.deepEqual(scheduleProgress(rows), { counts: { NOT_STARTED: 2, PRE_WIRED: 0, INSTALLED: 0, TESTED: 1 }, total: 3, done: 1, percent: 33 });
});

test('device schedule CSV quotes commas and neutralizes formulas', () => {
  const csv = scheduleCsv([{ key: 'k', printId: 'a', printName: 'Floor 1, East', page: 1, placementId: 'p', label: '=CAM', device: 'Dome "A"', system: 'Video', manufacturer: '', model: '', location: '', door: '', quantity: 1, status: 'INSTALLED', statusUpdatedAt: Date.UTC(2026, 9, 14), statusUpdatedBy: 'x@y' }], status => status.toLowerCase());
  const line = csv.split('\r\n')[1];
  assert.equal(line, `'=CAM,"Dome ""A""",Video,,,,,"Floor 1, East",1,1,installed,2026-10-14,x@y`);
});

test('technicians can update status, notes and pick list but not the schedule or crew', () => {
  const members = ['Tech@Shop.com', 'office@shop.com'];
  assert.deepEqual(cleanInstallPatch({ status: 'IN_PROGRESS', notes: 'Started\r\nday 1', picked: { a: true, b: false, c: 'yes' } }, { office: false, memberEmails: members }), { status: 'IN_PROGRESS', notes: 'Started\nday 1', picked: { a: true, b: false } });
  assert.match(cleanInstallPatch({ scheduledDate: '2026-11-02' }, { office: false, memberEmails: members }).error, /office/);
  assert.match(cleanInstallPatch({ techEmails: ['tech@shop.com'] }, { office: false, memberEmails: members }).error, /office/);
  assert.deepEqual(cleanInstallPatch({ scheduledDate: '2026-11-02', techEmails: ['TECH@shop.com', 'tech@shop.com'] }, { office: true, memberEmails: members }), { scheduledDate: '2026-11-02', techEmails: ['tech@shop.com'] });
  assert.match(cleanInstallPatch({ techEmails: ['stranger@x.com'] }, { office: true, memberEmails: members }).error, /not on this job/);
  assert.match(cleanInstallPatch({ scheduledDate: '11/02/2026' }, { office: true, memberEmails: members }).error, /valid date/);
  assert.match(cleanInstallPatch({ status: 'DONE' }, { office: true, memberEmails: members }).error, /valid install status/);
  assert.deepEqual(cleanInstallPatch({ scheduledDate: '' }, { office: true, memberEmails: members }), { scheduledDate: null });
});

test('a date schedules an unscheduled job; an explicit status wins', () => {
  assert.equal(nextInstallStatus('NOT_SCHEDULED', { scheduledDate: '2026-11-02' }), 'SCHEDULED');
  assert.equal(nextInstallStatus('IN_PROGRESS', { scheduledDate: '2026-11-02' }), 'IN_PROGRESS');
  assert.equal(nextInstallStatus('SCHEDULED', { status: 'COMPLETE', scheduledDate: '2026-11-02' }), 'COMPLETE');
  assert.deepEqual(cleanPicked(['a']), {});
  assert.deepEqual(applyPicked({ a: true, b: true }, { b: false, c: true }), { a: true, c: true });
});
