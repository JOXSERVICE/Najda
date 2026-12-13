const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const geoip = require('geoip-lite');
const HazardReport = require('../models/HazardReport');
const hazardsRouter = require('../routes/hazards.routes');

const reports = [
  {
    _id: 'latest-electric',
    type: 'electric',
    status: 'verified',
    location: { lat: 30.05, lng: 31.24 },
    address: 'Nasr City, Cairo',
    created_at: new Date('2026-12-13T04:00:00.000Z'),
    verified_at: new Date('2026-12-13T05:00:00.000Z'),
    note: 'must not be returned',
    verified_by: 'private-id'
  },
  {
    _id: 'older-fire',
    type: 'fire',
    status: 'verified',
    location: { lat: 30.12, lng: 31.24 },
    address: 'Dokki, Giza',
    created_at: new Date('2026-12-13T03:00:00.000Z'),
    verified_at: new Date('2026-12-13T04:00:00.000Z')
  }
];

const createQuery = (capture) => ({
  select(fields) {
    capture.selected = fields;
    return this;
  },
  sort(fields) {
    capture.sort = fields;
    return this;
  },
  limit(count) {
    capture.limit = count;
    return this;
  },
  async lean() {
    return reports;
  }
});

test('nearby endpoint uses local IP lookup and returns approximate public warnings only', async () => {
  const originalGeoLookup = geoip.lookup;
  const originalFind = HazardReport.find;
  const ipAddress = '198.51.100.23';
  const captured = {};
  const app = express();
  app.use((req, _res, next) => {
    Object.defineProperty(req, 'ip', { configurable: true, value: ipAddress });
    next();
  });
  app.use('/api', hazardsRouter);

  geoip.lookup = (address) => {
    assert.equal(address, ipAddress);
    return { country: 'EG', city: 'Cairo', region: 'C', ll: [30.0444, 31.2357] };
  };
  HazardReport.find = (query) => {
    captured.query = query;
    return createQuery(captured);
  };

  const server = app.listen(0);
  try {
    await new Promise((resolve) => server.once('listening', resolve));
    const address = server.address();
    const response = await fetch(`http://127.0.0.1:${address.port}/api/public/hazards/nearby`);
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(body.scope, 'approximate');
    assert.deepEqual(body.location, { kind: 'approximate', label: 'Cairo', radius_km: 10 });
    assert.equal(body.radius_km, 10);
    assert.deepEqual(body.data.map(({ id }) => id), ['latest-electric', 'older-fire']);
    assert.deepEqual(Object.keys(body.data[0]).sort(), ['area', 'confirmed_at', 'id', 'type']);
    assert.equal(JSON.stringify(body).includes(ipAddress), false);
    assert.equal(JSON.stringify(body).includes('30.0444'), false);
    assert.equal(JSON.stringify(body).includes('31.2357'), false);
    assert.equal(captured.query.status, 'verified');
    assert.ok(captured.query['location.lat'].$gte < 30.0444);
    assert.ok(captured.query['location.lat'].$lte > 30.0444);
    assert.ok(captured.query['location.lng'].$gte < 31.2357);
    assert.ok(captured.query['location.lng'].$lte > 31.2357);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    geoip.lookup = originalGeoLookup;
    HazardReport.find = originalFind;
  }
});

test('nearby endpoint falls back to latest verified Egypt warnings when local IP data is unavailable', async () => {
  const originalGeoLookup = geoip.lookup;
  const originalFind = HazardReport.find;
  const captured = {};
  const app = express();
  app.use((req, _res, next) => {
    Object.defineProperty(req, 'ip', { configurable: true, value: '198.51.100.24' });
    next();
  });
  app.use('/api', hazardsRouter);

  geoip.lookup = () => null;
  HazardReport.find = (query) => {
    captured.query = query;
    return createQuery(captured);
  };

  const server = app.listen(0);
  try {
    await new Promise((resolve) => server.once('listening', resolve));
    const address = server.address();
    const response = await fetch(`http://127.0.0.1:${address.port}/api/hazards/nearby`);
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.equal(body.scope, 'country');
    assert.equal(body.location, null);
    assert.equal(body.radius_km, null);
    assert.deepEqual(body.data.map(({ id }) => id), ['latest-electric', 'older-fire']);
    assert.equal(captured.query.status, 'verified');
    assert.equal(captured.limit, 500);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    geoip.lookup = originalGeoLookup;
    HazardReport.find = originalFind;
  }
});
