const test = require('node:test');
const assert = require('node:assert/strict');
const { getAddressParts } = require('../services/reverse-geocode.service');
const RoadReport = require('../models/RoadReport');

const sampleLocation = {
  display_name: 'شارع التحرير، حي النخيل، نكلا العنب، مركز إيتاي البارود، البحيرة',
  address: {
    road: 'شارع التحرير',
    neighbourhood: 'حي النخيل',
    village: 'نكلا العنب',
    county: 'مركز إيتاي البارود',
    state: 'البحيرة'
  }
};

test('reverse geocoding keeps the village and governorate in Arabic addresses', () => {
  const result = getAddressParts(sampleLocation, 'ar');

  assert.equal(result.address, 'شارع التحرير، حي النخيل، نكلا العنب، مركز إيتاي البارود، البحيرة');
  assert.equal(result.address_parts.village, 'نكلا العنب');
});

test('reverse geocoding formats English addresses with the same locality detail', () => {
  const result = getAddressParts({
    address: {
      road: 'Tahrir Street',
      neighbourhood: 'Palm District',
      village: 'Nakla El Enab',
      county: 'Etay El Baroud',
      state: 'Beheira'
    }
  }, 'en');

  assert.equal(result.address, 'Tahrir Street, Palm District, Nakla El Enab, Etay El Baroud, Beheira');
});

test('map-selected road reports do not require GPS accuracy or claim GPS verification', () => {
  const report = new RoadReport({
    location: { type: 'Point', coordinates: [31.2, 30.1] },
    location_name: 'Nakla El Enab',
    location_source: 'map',
    readable_address: { governorate: 'Beheira', area: 'Nakla El Enab', display: 'Nakla El Enab, Beheira' },
    district: 'Beheira',
    road_name: 'Tahrir Street',
    condition: 'blocked',
    severity: 'medium',
    description: 'Road is blocked near the intersection.'
  });

  assert.equal(report.validateSync(), undefined);
  assert.equal(report.evidence.gps_verified, false);
  assert.equal(report.gps_accuracy_m, undefined);
  assert.equal(report.captured_at, undefined);
});
