const test = require('node:test');
const assert = require('node:assert/strict');
const { lookupApproximateLocation } = require('../services/ip-location.service');

test('IP lookup returns only a city label and coordinates for Egyptian addresses', () => {
  const address = '198.51.100.12';
  const result = lookupApproximateLocation(address, (ip) => {
    assert.equal(ip, address);
    return { country: 'EG', city: 'Cairo', region: 'C', ll: [30.0444, 31.2357] };
  });

  assert.deepEqual(result, { label: 'Cairo', lat: 30.0444, lng: 31.2357 });
  assert.equal('ip' in result, false);
});

test('IP lookup uses a known governorate name when the city is unavailable', () => {
  const result = lookupApproximateLocation('198.51.100.13', () => ({
    country: 'EG',
    region: 'EG-GZ',
    ll: [30.0131, 31.2089]
  }));

  assert.deepEqual(result, { label: 'Giza', lat: 30.0131, lng: 31.2089 });
});

test('IP lookup has no location for missing, foreign, or invalid results', () => {
  assert.equal(lookupApproximateLocation('', () => { throw new Error('must not look up an empty address'); }), null);
  assert.equal(lookupApproximateLocation('198.51.100.14', () => null), null);
  assert.equal(lookupApproximateLocation('198.51.100.15', () => ({
    country: 'US',
    city: 'New York',
    ll: [40.7, -74]
  })), null);
  assert.equal(lookupApproximateLocation('198.51.100.16', () => ({
    country: 'EG',
    ll: [40.7, -74]
  })), null);
  assert.equal(lookupApproximateLocation('198.51.100.17', () => ({
    country: 'EG',
    region: 'UNKNOWN',
    ll: [30.0444, 31.2357]
  })), null);
});
