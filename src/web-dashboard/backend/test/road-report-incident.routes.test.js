const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const RoadReport = require('../models/RoadReport');
const routes = require('../routes/routes');

test('staff confirmation applies to every report in an incident', async (context) => {
  const originalFind = RoadReport.find;
  const originalFindById = RoadReport.findById;
  const originalSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'incident-route-test-secret';
  const reports = [
    {
      _id: 'incident-root',
      duplicate_group_id: 'incident-root',
      duplicate_group_center: [31.25, 30],
      submitted_account_id: 'citizen-a',
      condition: 'blocked',
      status: 'pending',
      verification_status: 'UNVERIFIED',
      location: { type: 'Point', coordinates: [31.25, 30] },
      createdAt: new Date(),
      expires_at: new Date(Date.now() + 60 * 60 * 1000),
      save: async function save() { return this; }
    },
    {
      _id: 'incident-second',
      duplicate_group_id: 'incident-root',
      duplicate_group_center: [31.25, 30],
      submitted_account_id: 'citizen-b',
      condition: 'blocked',
      status: 'pending',
      verification_status: 'CORROBORATED',
      location: { type: 'Point', coordinates: [31.2502, 30] },
      createdAt: new Date(),
      expires_at: new Date(Date.now() + 60 * 60 * 1000),
      save: async function save() { return this; }
    }
  ];
  RoadReport.findById = (id) => ({
    select: async () => reports.find((report) => report._id === String(id)) || null
  });
  RoadReport.find = () => ({
    select: async () => reports
  });

  const app = express();
  app.use(express.json());
  app.use('/api/public', routes);
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  context.after(() => {
    RoadReport.find = originalFind;
    RoadReport.findById = originalFindById;
    if (originalSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalSecret;
    return new Promise((resolve) => server.close(resolve));
  });

  const token = jwt.sign({ _id: '65a000000000000000000001', role: 'responder', name: 'Responder' }, process.env.JWT_SECRET);
  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/public/staff/road-reports/incident-root/verify`, {
    method: 'PATCH',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ reason: 'Confirmed by staff' })
  });
  const result = await response.json();

  assert.equal(response.status, 200);
  assert.equal(result.success, true);
  assert.deepEqual(reports.map((report) => report.status), ['verified', 'verified']);
  assert.deepEqual(reports.map((report) => report.verification_status), ['OFFICIALLY_VERIFIED', 'OFFICIALLY_VERIFIED']);
  assert.ok(reports.every((report) => report.expires_at.getTime() > Date.now()));
});

test('citizen road-report feed returns one privacy-preserving summary per incident', async (context) => {
  const originalFind = RoadReport.find;
  const reports = ['citizen-a', 'citizen-b'].map((accountId, index) => ({
    _id: `public-report-${index}`,
    duplicate_group_id: 'incident-root',
    duplicate_group_center: [31.25, 30],
    submitted_account_id: accountId,
    reporter_name: `Private reporter ${index}`,
    condition: 'blocked',
    status: 'pending',
    verification_status: 'CORROBORATED',
    location: { type: 'Point', coordinates: [31.25 + index * 0.0001, 30] },
    readable_address: { area: 'Test village', governorate: 'Cairo', display: 'Test village, Cairo' },
    location_name: 'Test village',
    district: 'Cairo',
    road_name: 'Test road',
    severity: 'high',
    description: 'Road blocked.',
    createdAt: new Date(),
    expires_at: new Date(Date.now() + 60 * 60 * 1000)
  }));
  RoadReport.find = () => ({
    select() { return this; },
    limit: async () => reports
  });

  const app = express();
  app.use(express.json());
  app.use('/api/public', routes);
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  context.after(() => {
    RoadReport.find = originalFind;
    return new Promise((resolve) => server.close(resolve));
  });

  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/public/road-reports`);
  const result = await response.json();

  assert.equal(response.status, 200);
  assert.equal(result.count, 1);
  assert.equal(result.data[0].reporter_count, 2);
  assert.equal(result.data[0].citizen_message_ar, 'بلّغ 2 أشخاص عن مشكلة هنا');
  assert.equal(result.data[0].citizen_status_ar, 'غير مؤكد');
  assert.equal(JSON.stringify(result).includes('citizen-a'), false);
  assert.equal(JSON.stringify(result).includes('Private reporter'), false);
});
