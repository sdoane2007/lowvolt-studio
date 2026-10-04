import assert from 'node:assert/strict';
import test from 'node:test';
import { deviceTypes, productsForDevice } from '../app/lib/device-catalog.ts';
import { cameraRecords, cameraKey } from '../app/lib/camera-presets.ts';
import { cameraProfile, cameraGeometry } from '../app/lib/camera-preview.ts';

test('every selectable camera has an explicit preview support decision', () => {
  for (const subtype of deviceTypes.find(t => t.id === 'camera').subtypes)
    for (const maker of productsForDevice('camera', subtype.id))
      for (const model of maker.models)
        assert.ok(cameraRecords[cameraKey(maker.manufacturer, model)], `${maker.manufacturer} ${model}`);
});
test('verified presets contain usable optical settings and source links', () => {
  for (const [key, record] of Object.entries(cameraRecords)) {
    assert.equal(record.status === 'verified', record.presets.length > 0, key);
    if (!record.presets.length) assert.ok(record.note, key);
    for (const p of record.presets) {
      assert.ok(Number.isInteger(p.width) && Number.isInteger(p.height) && p.width > 0 && p.height > 0, key);
      assert.ok(p.minAngle > 0 && p.minAngle <= p.maxAngle && p.maxAngle < 180, key);
      assert.equal(new URL(p.source).protocol, 'https:');
      assert.ok(cameraGeometry(50, p.maxAngle, p.width, p.height, 4.5));
    }
  }
});
test('exact matching never guesses another model or a panoramic resolution', () => {
  assert.equal(cameraProfile('Axis', 'P3265'), undefined);
  assert.equal(cameraProfile('Hanwha Vision', 'XNE-C9083R'), undefined);
  assert.equal(cameraProfile('Axis', 'M4328-P'), undefined);
  assert.equal(cameraProfile('Axis', ' P3719-PLE ').width, 2560);
  assert.equal(cameraProfile('Hanwha Vision', 'PNM-C32083RVQ').width, 3840);
  assert.equal(cameraGeometry(50, 360, 3840, 2160, 4.5), null);
});
