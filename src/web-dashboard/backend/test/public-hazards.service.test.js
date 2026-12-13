const test = require('node:test');
const assert = require('node:assert/strict');
const {
  getPublicNearbyHazards,
  matchesGovernorate,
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

test('nearby hazards are verified, within 2 km, prioritized, and limited to three public fields', () => {
  const hazards = [
    report('recent-fire', { verified_at: new Date(now - 5 * 60 * 1000) }),
    report('electric', { type: 'electric', location: { lat: 30.045, lng: 31.2357 } }),
    report('gas', { type: 'gas-leak', location: { lat: 30.045, lng: 31.2357 } }),
    report('building', {
      type: 'building-collapse',
      verified_at: new Date(now - 2 * 60 * 1000)
    }),
    report('pending', { status: 'pending' }),
    report('far', { location: { lat: 30.1, lng: 31.2357 } }),
    report('old-flood', {
      type: 'flood',
      created_at: new Date(now - 13 * 60 * 60 * 1000)
    })
  ];

  const result = getPublicNearbyHazards(hazards, { lat: 30.0444, lng: 31.2357 }, now);

  assert.deepEqual(result.map(({ id }) => id), ['electric', 'gas', 'building']);
  assert.deepEqual(Object.keys(result[0]).sort(), ['area', 'confirmed_at', 'id', 'type']);
  assert.equal(result[2].area, 'Dokki');
  assert.equal('note' in result[2], false);
  assert.equal('landmark' in result[2], false);
  assert.equal('verified_by' in result[2], false);
});

test('approximate IP location uses a 10 km radius and returns only public warning fields', () => {
  const hazards = [
    report('within-ten-km', { location: { lat: 30.13, lng: 31.2357 } }),
    report('outside-ten-km', { location: { lat: 30.2, lng: 31.2357 } }),
    report('electric-nearby', {
      type: 'electric',
      location: { lat: 30.1, lng: 31.2357 }
    })
  ];

  const result = getPublicNearbyHazards(
    hazards,
    { lat: 30.0444, lng: 31.2357, radiusKm: 10 },
    now
  );

  assert.deepEqual(result.map(({ id }) => id), ['electric-nearby', 'within-ten-km']);
  assert.deepEqual(Object.keys(result[0]).sort(), ['area', 'confirmed_at', 'id', 'type']);
});

test('country fallback returns the latest verified warnings without choosing a location', () => {
  const hazards = [
    report('older', { verified_at: new Date(now - 20 * 60 * 1000) }),
    report('newest', { verified_at: new Date(now - 2 * 60 * 1000) }),
    report('middle', { verified_at: new Date(now - 10 * 60 * 1000) }),
    report('pending', { status: 'pending', verified_at: new Date(now) })
  ];

  assert.deepEqual(
    getPublicNearbyHazards(hazards, { country: true }, now).map(({ id }) => id),
    ['newest', 'middle', 'older']
  );
});

test('governorate matching accepts Arabic and English labels', () => {
  assert.equal(matchesGovernorate('شارع التحرير، القاهرة', 'cairo'), true);
  assert.equal(matchesGovernorate('Dokki, Giza', 'giza'), true);
  assert.equal(matchesGovernorate('Dokki, Giza', 'cairo'), false);
});

test('building-collapse addresses are reduced to the area', () => {
  assert.equal(publicArea('Tahrir Street, Dokki, Giza', 'building-collapse'), 'Dokki');
  assert.equal(publicArea('Cairo, Nasr City, Street 10', 'building-collapse'), 'Nasr City');
});
