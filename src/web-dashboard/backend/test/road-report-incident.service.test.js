const test = require('node:test');
const assert = require('node:assert/strict');
const { groupRoadReportIncidents } = require('../services/road-report-incident.service');

const now = Date.now();
const makeReport = (id, longitude, reporterId, overrides = {}) => ({
  _id: id,
  duplicate_group_id: 'incident-root',
  duplicate_group_center: [31.25, 30],
  submitted_account_id: reporterId,
  condition: 'blocked',
  status: 'pending',
  verification_status: 'UNVERIFIED',
  location: { type: 'Point', coordinates: [longitude, 30] },
  createdAt: new Date(now + Number(id.slice(-1)) * 1000),
  expires_at: new Date(now + 60 * 60 * 1000),
  ...overrides
});

test('three submissions by one user form one incident with one reporter', () => {
  const incidents = groupRoadReportIncidents([
    makeReport('report-1', 31.25, 'citizen-a'),
    makeReport('report-2', 31.2501, 'citizen-a'),
    makeReport('report-3', 31.2499, 'citizen-a')
  ], now);

  assert.equal(incidents.length, 1);
  assert.equal(incidents[0].report_count, 3);
  assert.equal(incidents[0].reporter_count, 1);
});

test('three different users within 50 metres form one incident with three reporters', () => {
  const incidents = groupRoadReportIncidents([
    makeReport('report-1', 31.25, 'citizen-a'),
    makeReport('report-2', 31.2503, 'citizen-b'),
    makeReport('report-3', 31.2497, 'citizen-c')
  ], now);

  assert.equal(incidents.length, 1);
  assert.equal(incidents[0].reporter_count, 3);
});

test('a report beyond 50 metres from the fixed centre cannot join through a report chain', () => {
  const incidents = groupRoadReportIncidents([
    makeReport('report-1', 31.25, 'citizen-a'),
    makeReport('report-2', 31.25045, 'citizen-b'),
    makeReport('report-3', 31.2509, 'citizen-c')
  ], now);

  assert.equal(incidents.length, 2);
  assert.deepEqual(incidents.map((incident) => incident.report_count), [2, 1]);
  assert.deepEqual(incidents.map((incident) => incident.center), [[31.25, 30], [31.2509, 30]]);
});

test('a report more than 100 metres from the incident centre is separate', () => {
  const incidents = groupRoadReportIncidents([
    makeReport('report-1', 31.25, 'citizen-a'),
    makeReport('report-2', 31.2511, 'citizen-b')
  ], now);

  assert.equal(incidents.length, 2);
  assert.deepEqual(incidents.map((incident) => incident.report_count), [1, 1]);
});

test('a report after resolution stays separate from the closed incident at the same place', () => {
  const incidents = groupRoadReportIncidents([
    makeReport('report-1', 31.25, 'citizen-a', {
      duplicate_group_id: 'resolved-incident',
      status: 'resolved',
      resolved_at: new Date(now - 1000)
    }),
    makeReport('report-2', 31.25, 'citizen-a', {
      duplicate_group_id: 'new-incident',
      createdAt: new Date(now + 1000)
    })
  ], now, { includeClosed: true });

  assert.equal(incidents.length, 2);
  assert.deepEqual(incidents.map((incident) => incident.status), ['resolved', 'pending']);
  assert.deepEqual(incidents.map((incident) => incident.report_count), [1, 1]);
});

test('incident summary includes first and last report times without exposing reporter ids', () => {
  const firstTime = new Date(now - 60 * 60 * 1000);
  const lastTime = new Date(now - 5 * 60 * 1000);
  const [incident] = groupRoadReportIncidents([
    makeReport('report-1', 31.25, 'private-a', { createdAt: firstTime, description: 'First note' }),
    makeReport('report-2', 31.2501, 'private-b', { createdAt: lastTime, description: 'Second note', photos: [{ url: 'photo-url' }] })
  ], now);

  assert.equal(incident.first_reported_at.getTime(), firstTime.getTime());
  assert.equal(incident.last_reported_at.getTime(), lastTime.getTime());
  assert.deepEqual(incident.photos, [{ url: 'photo-url' }]);
  assert.deepEqual(incident.report_details.map((detail) => detail.note), ['First note', 'Second note']);
  assert.equal(incident.report_details[1].photos[0].url, 'photo-url');
  assert.equal(JSON.stringify(incident).includes('private-a'), false);
  assert.equal(JSON.stringify(incident).includes('private-b'), false);
});
