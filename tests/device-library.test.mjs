import assert from 'node:assert/strict';
import test from 'node:test';
import { deviceTypes, libraryDeviceTypes, findDeviceSubtype, productsForDevice, productPhotoForDevice } from '../app/lib/device-catalog.ts';
import { industryProducts } from '../app/lib/industry-products.ts';

test('library offers categories while all photographed products remain selectable and saved IDs resolve', () => {
  const visible = libraryDeviceTypes.flatMap(type => type.subtypes);
  assert.ok(visible.every(subtype => !subtype.manufacturer && !subtype.model));
  for (const product of industryProducts.filter(product => product.photo)) {
    const saved = findDeviceSubtype(`product-${product.id}`);
    assert.ok(saved, product.id);
    assert.equal(saved.subtype.model, product.model);
    assert.ok(!visible.some(subtype => subtype.id === saved.subtype.id));
    assert.ok(visible.some(subtype => subtype.id === product.baseSubtype));
    assert.ok(productsForDevice(saved.type.id, product.baseSubtype).some(option => option.manufacturer === product.manufacturer && option.models.includes(product.model)), product.id);
    assert.equal(productPhotoForDevice(product.baseSubtype, product.manufacturer, product.model), product.photo);
  }
  assert.ok(deviceTypes.flatMap(type => type.subtypes).length > visible.length);
});

test('one intrusion panel category retains DMP selection and legacy placements', () => {
  assert.deepEqual(libraryDeviceTypes.find(type => type.id === 'intrusion-panel').subtypes.map(subtype => subtype.id), ['intrusion-panel-generic']);
  assert.ok(productsForDevice('intrusion-panel', 'intrusion-panel-generic').some(option => option.manufacturer === 'DMP' && option.models.includes('XR550')));
  assert.ok(findDeviceSubtype('dmp-panel'));
  const cameras = libraryDeviceTypes.find(type => type.id === 'camera').subtypes;
  for (const id of ['dome-camera', 'bullet-camera', 'ptz-camera', 'dual-head-camera']) assert.ok(cameras.some(subtype => subtype.id === id));
});
