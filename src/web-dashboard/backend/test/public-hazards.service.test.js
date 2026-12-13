const test = require('node:test');
const assert = require('node:assert/strict');
const {
  getPublicNearbyHazards,
  publicArea
} = require('../services/public-hazards.service');

const now = Date.now();
const report = (id, overrides = {}) => ({
  _id: id,
  type: 'fire',
  status: 'verified',
  location: { lat: 30.0444, lng: 31.2357 },
  address: 'Tahrir Street, Dokki, Giza',
  created_at: new Date(now - 60 * 60 * 1000),
  verified_at: new Date(now - 30 * 60 * 1000),
  note: 'private reporter text',
  landmark: 'private landmark',
  verified_by: 'staff-id',
  ...overrides
});

test('nearby hazards return verified, unexpired, prioritized warnings with distance and no coordinates', () => {
  const hazards = [
    report('recent-fire', { verified_at: new Date(now - 5 * 60 * 1000) }),
    report('electric', { type: 'electric', location: { lat: 30.045, lng: 31.2357 } }),
    report('gas', { type: 'gas-leak', location: { lat: 30.045, lng: 31.2357 } }),
    report('building', {
      type: 'building-collapse',
      verified_at: new Date(now - 2 * 60 * 1000)
    }),
    report('flood', {
      type: 'flood',
      water_depth: 0.6,
      verified_at: new Date(now - 3 * 60 * 1000)
    }),
    report('road-accident', { type: 'road-accident' }),
    report('road-hazard', {
      type: 'road-hazard',
      severity: 'critical',
      verified_at: new Date(now - 4 * 60 * 1000)
    }),
    report('pending', { status: 'pending' }),
    report('far', { location: { lat: 30.1, lng: 31.2357 } }),
    report('old-flood', {
      type: 'flood',
      created_at: new Date(now - 13 * 60 * 60 * 1000)
    })
  ];

  const result = getPublicNearbyHazards(hazards, { lat: 30.0444, lng: 31.2357 }, now);

  assert.deepEqual(result.map(({ id }) => id), ['electric', 'gas', 'building', 'flood', 'road-hazard']);
  assert.deepEqual(Object.keys(result[0]).sort(), [
    'area', 'confirmed_at', 'danger_level', 'distance_m', 'id', 'type'
  ]);
  assert.equal(result[2].area, 'Dokki');
  assert.equal(result[2].danger_level, 'critical');
  assert.equal(result[3].water_depth, 0.6);
  assert.equal(result[4].danger_level, 'critical');
  assert.ok(result[0].distance_m > 0);
  assert.equal(JSON.stringify(result).includes('30.045'), false);
  assert.equal('note' in result[2], false);
  assert.equal('landmark' in result[2], false);
  assert.equal('verified_by' in result[2], false);
});

test('nearby results are limited to five and building-collapse reports expose area only', () => {
  const hazards = Array.from({ length: 7 }, (_, index) =>
    report(`report-${index}`, {
      type: 'building-collapse',
      address: `Apartment ${index}, Nasr City, Cairo`,
      location: { lat: 30.0444 + index / 100_000, lng: 31.2357 }
    })
  );
  const result = getPublicNearbyHazards(hazards, { lat: 30.0444, lng: 31.2357 }, now);

  assert.equal(result.length, 5);
  assert.ok(result.every(({ area }) => area === 'Nasr City'));
  assert.equal(publicArea('Apartment 5, Nasr City, Cairo', 'building-collapse'), 'Nasr City');
  assert.equal(publicArea('12 Tahrir Street', 'building-collapse'), '');
});

test('all supported hazard types and road reports remain eligible for nearby results', () => {
  const types = [
    'flood',
    'building-collapse',
    'fire',
    'gas-leak',
    'electric',
    'road-accident',
    'road-hazard'
  ];

  for (const type of types) {
    const result = getPublicNearbyHazards([
      report(`type-${type}`, { type })
    ], { lat: 30.0444, lng: 31.2357 }, now);
    assert.equal(result[0]?.type, type);
  }
});
