import test from 'node:test';
import assert from 'node:assert/strict';
import { buildBypassViaPointPairs, selectFastestHazardFreeDetour } from './routeDetourPlanner.js';

test('builds paired via points on both sides of the route hazard', () => {
  const route = Array.from({ length: 11 }, (_, index) => [30, 31 + index * 0.001]);
  const pairs = buildBypassViaPointPairs(route, [30, 31.005], [200], 300);

  assert.equal(pairs.length, 2);
  assert.ok(pairs.every((pair) => pair.before[0] !== 30 && pair.after[0] !== 30));
  assert.notEqual(pairs[0].before[0], pairs[1].before[0]);
  assert.ok(pairs.every((pair) => pair.before[1] < pair.after[1]));
});

test('chooses the fastest OSRM candidate that avoids every confirmed incident', () => {
  const routes = [{ duration: 9 }, { duration: 6 }, { duration: 12 }];
  const impacts = [
    { route_index: 0, confirmed_hazards: [{ _id: 'incident-a' }] },
    { route_index: 1, confirmed_hazards: [] },
    { route_index: 2, confirmed_hazards: [] }
  ];

  assert.equal(selectFastestHazardFreeDetour(routes, impacts).route.duration, 6);
});

test('returns no detour when every OSRM candidate meets a confirmed incident', () => {
  const routes = [{ duration: 9 }, { duration: 6 }];
  const impacts = routes.map((_, route_index) => ({
    route_index,
    confirmed_hazards: [{ _id: 'incident-a' }]
  }));

  assert.equal(selectFastestHazardFreeDetour(routes, impacts), null);
});
