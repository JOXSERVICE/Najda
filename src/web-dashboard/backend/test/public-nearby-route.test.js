const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const HazardReport = require('../models/HazardReport');
const RoadReport = require('../models/RoadReport');
const hazardsRouter = require('../routes/hazards.routes');

const now = Date.now();
const hazardReports = [
  {
    _id: 'electric-nearby',
    type: 'electric',
    status: 'verified',
    location: { lat: 30.05, lng: 31.24 },
    address: 'Nasr City, Cairo',
    created_at: new Date(now - 60 * 60 * 1000),
    verified_at: new Date(now - 5 * 60 * 1000)
  },
  {
    _id: 'flood-nearby',
    type: 'flood',
    status: 'verified',
    location: { lat: 30.06, lng: 31.24 },
    address: 'Dokki, Giza',
    water_depth: 0.6,
    created_at: new Date(now - 60 * 60 * 1000),
    verified_at: new Date(now - 4 * 60 * 1000),
    note: 'must not be returned'
  }
];
const roadReports = [{
  _id: 'road-incident',
  location: { type: 'Point', coordinates: [31.241, 30.051] },
  location_name: 'Tahrir',
  readable_address: { street: 'Tahrir Street', area: 'Downtown' },
  district: 'Cairo',
  road_name: 'Tahrir Street',
  condition: 'blocked',
  severity: 'high',
  status: 'verified',
  verification_status: 'OFFICIALLY_VERIFIED',
  verified_at: new Date(now - 3 * 60 * 1000),
  createdAt: new Date(now - 60 * 60 * 1000),
  expires_at: new Date(now + 60 * 60 * 1000),
  duplicate_group_id: 'road-incident',
  duplicate_group_center: [31.241, 30.051]
}];

const createQuery = (capture, reports) => ({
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

const createServer = () => {
  const app = express();
  app.use(express.json());
  app.use('/api', hazardsRouter);
  return app.listen(0);
};

test('nearby endpoint requires a citizen or staff token before querying warnings', async () => {
  const originalSecret = process.env.JWT_SECRET;
  const originalHazardFind = HazardReport.find;
  const originalRoadFind = RoadReport.find;
  process.env.JWT_SECRET = 'nearby-route-test-secret';
  let queryCount = 0;
  HazardReport.find = () => {
    queryCount += 1;
    return createQuery({}, hazardReports);
  };
  RoadReport.find = () => {
    queryCount += 1;
    return createQuery({}, roadReports);
  };
  const server = createServer();

  try {
    await new Promise((resolve) => server.once('listening', resolve));
    const url = `http://127.0.0.1:${server.address().port}/api/hazards/nearby`;
    const body = JSON.stringify({ lat: 30.0444, lng: 31.2357 });
    const missingToken = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
    const invalidToken = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer invalid' },
      body
    });
    const wrongRole = jwt.sign({ role: 'anonymous' }, process.env.JWT_SECRET);
    const unauthorizedRole = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${wrongRole}` },
      body
    });

    assert.equal(missingToken.status, 401);
    assert.equal(invalidToken.status, 401);
    assert.equal(unauthorizedRole.status, 401);
    assert.equal(queryCount, 0);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    HazardReport.find = originalHazardFind;
    RoadReport.find = originalRoadFind;
    if (originalSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalSecret;
  }
});

test('nearby endpoint returns safe, verified hazards and road reports without coordinates', async () => {
  const originalSecret = process.env.JWT_SECRET;
  const originalHazardFind = HazardReport.find;
  const originalRoadFind = RoadReport.find;
  process.env.JWT_SECRET = 'nearby-route-test-secret';
  const captured = {};
  HazardReport.find = (query) => {
    captured.hazardsQuery = query;
    return createQuery(captured, hazardReports);
  };
  RoadReport.find = (query) => {
    captured.roadQuery = query;
    return createQuery(captured, roadReports);
  };
  const server = createServer();

  try {
    await new Promise((resolve) => server.once('listening', resolve));
    const citizenToken = jwt.sign({ citizenId: 'citizen-test', role: 'citizen' }, process.env.JWT_SECRET);
    const url = `http://127.0.0.1:${server.address().port}/api/hazards/nearby`;
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${citizenToken}`
      },
      body: JSON.stringify({ lat: 30.0444, lng: 31.2357 })
    });
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.deepEqual(body.data.map(({ type }) => type), ['electric', 'road-hazard', 'flood']);
    assert.deepEqual(Object.keys(body.data[0]).sort(), [
      'area', 'confirmed_at', 'danger_level', 'distance_m', 'id', 'type'
    ]);
    assert.equal(body.data[1].area, 'Tahrir Street, Downtown');
    assert.equal(body.data[2].water_depth, 0.6);
    assert.equal(JSON.stringify(body).includes('30.0444'), false);
    assert.equal(JSON.stringify(body).includes('31.2357'), false);
    assert.equal(JSON.stringify(body).includes('must not be returned'), false);
    assert.equal(captured.hazardsQuery.status, 'verified');
    assert.equal(captured.roadQuery.verification_status, 'OFFICIALLY_VERIFIED');
    assert.equal(captured.roadQuery.location.$near.$maxDistance, 2000);

    const staffToken = jwt.sign({ _id: 'staff-test', role: 'responder' }, process.env.JWT_SECRET);
    const staffResponse = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${staffToken}`
      },
      body: JSON.stringify({ lat: 30.0444, lng: 31.2357 })
    });
    assert.equal(staffResponse.status, 200);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    HazardReport.find = originalHazardFind;
    RoadReport.find = originalRoadFind;
    if (originalSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalSecret;
  }
});
