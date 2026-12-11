const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const RoadReport = require('../models/RoadReport');
const CitizenNotification = require('../models/CitizenNotification');
const WebPushSubscription = require('../models/WebPushSubscription');
const routes = require('../routes/routes');

test('resolving an incident saves notifications only for its reporters', async (context) => {
  const originals = {
    find: RoadReport.find,
    findById: RoadReport.findById,
    updateNotification: CitizenNotification.updateOne,
    findSubscriptions: WebPushSubscription.find,
    deleteExpiredSubscriptions: WebPushSubscription.deleteMany,
    jwtSecret: process.env.JWT_SECRET,
    vapidPublicKey: process.env.VAPID_PUBLIC_KEY,
    vapidPrivateKey: process.env.VAPID_PRIVATE_KEY,
    vapidSubject: process.env.VAPID_SUBJECT
  };
  const incidentId = '507f1f77bcf86cd799439001';
  const reportId = '507f1f77bcf86cd799439002';
  const unrelatedReportId = '507f1f77bcf86cd799439003';
  const reporterA = '507f1f77bcf86cd799439011';
  const reporterB = '507f1f77bcf86cd799439012';
  const unrelatedReporter = '507f1f77bcf86cd799439013';
  process.env.JWT_SECRET = 'road-report-notifications-route-test';
  delete process.env.VAPID_PUBLIC_KEY;
  delete process.env.VAPID_PRIVATE_KEY;
  delete process.env.VAPID_SUBJECT;

  const reports = [
    {
      _id: incidentId,
      duplicate_group_id: incidentId,
      duplicate_group_center: [31.25, 30],
      submitted_account_id: reporterA,
      condition: 'blocked',
      status: 'verified',
      verification_status: 'OFFICIALLY_VERIFIED',
      location: { type: 'Point', coordinates: [31.25, 30] },
      createdAt: new Date(),
      expires_at: new Date(Date.now() + 60 * 60 * 1000),
      save: async function save() { return this; }
    },
    {
      _id: reportId,
      duplicate_group_id: incidentId,
      duplicate_group_center: [31.25, 30],
      submitted_account_id: reporterB,
      condition: 'blocked',
      status: 'verified',
      verification_status: 'OFFICIALLY_VERIFIED',
      location: { type: 'Point', coordinates: [31.2501, 30] },
      createdAt: new Date(),
      expires_at: new Date(Date.now() + 60 * 60 * 1000),
      save: async function save() { return this; }
    },
    {
      _id: unrelatedReportId,
      duplicate_group_id: unrelatedReportId,
      duplicate_group_center: [31.25, 30],
      submitted_account_id: unrelatedReporter,
      condition: 'blocked',
      status: 'verified',
      verification_status: 'OFFICIALLY_VERIFIED',
      location: { type: 'Point', coordinates: [31.2502, 30] },
      createdAt: new Date(),
      expires_at: new Date(Date.now() + 60 * 60 * 1000),
      save: async function save() { return this; }
    }
  ];
  RoadReport.findById = (id) => ({
    select: async () => reports.find((report) => String(report._id) === String(id)) || null
  });
  RoadReport.find = () => ({ select: async () => reports });

  const savedNotifications = [];
  let subscriptionQuery;
  CitizenNotification.updateOne = async (...args) => { savedNotifications.push(args); };
  WebPushSubscription.deleteMany = async () => ({ deletedCount: 0 });
  WebPushSubscription.find = (query) => {
    subscriptionQuery = query;
    return { lean: async () => [] };
  };

  const app = express();
  app.use(express.json());
  app.use('/api/public', routes);
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  context.after(() => {
    RoadReport.find = originals.find;
    RoadReport.findById = originals.findById;
    CitizenNotification.updateOne = originals.updateNotification;
    WebPushSubscription.find = originals.findSubscriptions;
    WebPushSubscription.deleteMany = originals.deleteExpiredSubscriptions;
    for (const [key, value] of [
      ['JWT_SECRET', originals.jwtSecret],
      ['VAPID_PUBLIC_KEY', originals.vapidPublicKey],
      ['VAPID_PRIVATE_KEY', originals.vapidPrivateKey],
      ['VAPID_SUBJECT', originals.vapidSubject]
    ]) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    return new Promise((resolve) => server.close(resolve));
  });

  const token = jwt.sign({ _id: '65a000000000000000000001', role: 'responder' }, process.env.JWT_SECRET);
  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/public/staff/road-reports/${incidentId}/resolve`, {
    method: 'PATCH',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ notes: 'Resolved for notification test.' })
  });
  const result = await response.json();

  assert.equal(response.status, 200);
  assert.equal(result.notifications.inAppSaved, 2);
  assert.equal(result.notifications.pushConfigured, false);
  assert.deepEqual(savedNotifications.map(([filter]) => filter.citizen_id).sort(), [reporterA, reporterB]);
  assert.deepEqual(subscriptionQuery.citizen_id.$in.sort(), [reporterA, reporterB]);
  assert.deepEqual(reports.map((report) => report.status), ['resolved', 'resolved', 'verified']);

  const repeatedResponse = await fetch(`http://127.0.0.1:${server.address().port}/api/public/staff/road-reports/${incidentId}/resolve`, {
    method: 'PATCH',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ notes: 'Repeated resolution must not resend notifications.' })
  });
  const repeatedResult = await repeatedResponse.json();
  assert.equal(repeatedResponse.status, 200);
  assert.equal(repeatedResult.notifications, undefined);
  assert.equal(savedNotifications.length, 2);
});
