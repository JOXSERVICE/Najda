const test = require('node:test');
const assert = require('node:assert/strict');
const {
  CORROBORATION_WINDOW_MS,
  getDistinctReporterIds,
  isActiveConfirmedRoadReport,
  isActiveUnconfirmedRoadReport,
  routeImpactForCandidates
} = require('../services/road-hazard.service');

const now = Date.now();
const routeThroughSpot = [[31.2, 30], [31.3, 30]];
const confirmedReport = (overrides = {}) => ({
  _id: 'confirmed',
  status: 'verified',
  verification_status: 'OFFICIALLY_VERIFIED',
  createdAt: new Date(now - 60 * 60 * 1000),
  expires_at: new Date(now + 60 * 60 * 1000),
  location: { type: 'Point', coordinates: [31.25, 30] },
  ...overrides
});
const assertCoordinatesNear = (actual, expected) => {
  assert.ok(Math.abs(actual[0] - expected[0]) < 1e-8);
  assert.ok(Math.abs(actual[1] - expected[1]) < 1e-8);
};

test('a route within 30 metres of a staff-confirmed spot is impacted at the exact meeting point', () => {
  const analysis = routeImpactForCandidates([routeThroughSpot], [confirmedReport()], now);
  const hazard = analysis.routes[0].confirmed_hazards[0];

  assert.equal(analysis.selected_route_index, 0);
  assert.equal(analysis.no_hazardous_alternative, true);
  assertCoordinatesNear(hazard.route_point, [31.25, 30]);
  assert.equal(hazard.route_distance_m, 0);
});

test('a parallel street 200 metres away and a far route are not impacted', () => {
  const parallelStreet = [[31.2, 30.0018], [31.3, 30.0018]];
  const farRoute = [[31.2, 30.02], [31.3, 30.02]];
  const analysis = routeImpactForCandidates([parallelStreet, farRoute], [confirmedReport()], now);

  assert.deepEqual(analysis.routes.map((route) => route.confirmed_hazards), [[], []]);
  assert.equal(analysis.selected_route_index, 0);
  assert.equal(analysis.no_hazardous_alternative, false);
});

test('only reports within 30 metres of the route affect it', () => {
  const inside = confirmedReport({
    location: { type: 'Point', coordinates: [31.25, 30.00025] }
  });
  const outside = confirmedReport({
    _id: 'outside-30m',
    location: { type: 'Point', coordinates: [31.25, 30.00029] }
  });

  assert.equal(routeImpactForCandidates([routeThroughSpot], [inside], now).routes[0].confirmed_hazards.length, 1);
  assert.equal(routeImpactForCandidates([routeThroughSpot], [outside], now).routes[0].confirmed_hazards.length, 0);
});

test('all route alternatives are assessed and a clear alternative is selected', () => {
  const corroborated = confirmedReport({
    _id: 'corroborated',
    status: 'pending',
    verification_status: 'CORROBORATED'
  });
  const singleReport = confirmedReport({
    _id: 'single',
    status: 'pending',
    verification_status: 'UNVERIFIED'
  });
  const resolvedReport = confirmedReport({
    _id: 'resolved',
    status: 'resolved',
    resolved_at: new Date(now - 1000)
  });
  const expiredReport = confirmedReport({ _id: 'expired', expires_at: new Date(now - 1000) });
  const farAlternative = [[31.2, 30.01], [31.3, 30.01]];
  const analysis = routeImpactForCandidates(
    [routeThroughSpot, farAlternative],
    [confirmedReport(), corroborated, singleReport, resolvedReport, expiredReport],
    now
  );

  assert.equal(analysis.routes[0].confirmed_hazards.length, 1);
  assert.deepEqual(analysis.routes[0].unconfirmed_warnings.map(({ _id }) => _id), ['corroborated']);
  assert.deepEqual(analysis.routes[1].confirmed_hazards, []);
  assert.equal(analysis.selected_route_index, 1);
  assert.equal(analysis.no_hazardous_alternative, false);
});

test('staff-drawn affected segments match crossing routes and return their crossing point', () => {
  const report = confirmedReport({
    affected_segment: { coordinates: [[31.25, 29.99], [31.25, 30.01]] }
  });
  const analysis = routeImpactForCandidates([routeThroughSpot], [report], now);
  const hazard = analysis.routes[0].confirmed_hazards[0];

  assertCoordinatesNear(hazard.route_point, [31.25, 30]);
  assertCoordinatesNear(hazard.hazard_point, [31.25, 30]);
  assert.deepEqual(hazard.affected_segment.coordinates, report.affected_segment.coordinates);
});

test('unconfirmed and confirmed reports expire at their configured times', () => {
  assert.equal(isActiveConfirmedRoadReport(confirmedReport(), now), true);
  assert.equal(isActiveConfirmedRoadReport(confirmedReport({ expires_at: new Date(now) }), now), false);
  assert.equal(isActiveConfirmedRoadReport(confirmedReport({
    expires_at: undefined,
    verified_at: new Date(now - 13 * 60 * 60 * 1000)
  }), now), false);
  const corroborated = confirmedReport({
    status: 'pending',
    verification_status: 'CORROBORATED',
    createdAt: new Date(now - 60 * 60 * 1000)
  });
  assert.equal(isActiveUnconfirmedRoadReport(corroborated, now), true);
  assert.equal(isActiveUnconfirmedRoadReport({
    ...corroborated,
    createdAt: new Date(now - CORROBORATION_WINDOW_MS - 1)
  }, now), false);
  const reports = [
    { status: 'pending', verification_status: 'UNVERIFIED', submitted_account_id: 'a', createdAt: new Date(now - 1000), expires_at: new Date(now + CORROBORATION_WINDOW_MS) },
    { status: 'pending', verification_status: 'CORROBORATED', submitted_account_id: 'b', createdAt: new Date(now - 1000), expires_at: new Date(now + CORROBORATION_WINDOW_MS) },
    { status: 'pending', verification_status: 'CORROBORATED', submitted_account_id: 'a', createdAt: new Date(now - 1000), expires_at: new Date(now + CORROBORATION_WINDOW_MS) }
  ];

  assert.deepEqual([...getDistinctReporterIds(reports, now)], ['a', 'b']);
});
