const EARTH_RADIUS_METERS = 6371008.8;
const ROUTE_PROXIMITY_METERS = 30;
const CORROBORATION_DISTANCE_METERS = 100;
const CORROBORATION_WINDOW_MS = 2 * 60 * 60 * 1000;

const toRadians = (degrees) => degrees * Math.PI / 180;

const project = ([longitude, latitude], referenceLatitude) => [
  EARTH_RADIUS_METERS * toRadians(longitude) * Math.cos(toRadians(referenceLatitude)),
  EARTH_RADIUS_METERS * toRadians(latitude)
];

const unproject = ([x, y], referenceLatitude) => [
  x / (EARTH_RADIUS_METERS * Math.cos(toRadians(referenceLatitude))) * 180 / Math.PI,
  y / EARTH_RADIUS_METERS * 180 / Math.PI
];

const distance = (a, b) => {
  const referenceLatitude = (a[1] + b[1]) / 2;
  const projectedA = project(a, referenceLatitude);
  const projectedB = project(b, referenceLatitude);
  return Math.hypot(projectedA[0] - projectedB[0], projectedA[1] - projectedB[1]);
};

const nearestPointOnSegment = (point, start, end, referenceLatitude) => {
  const projectedPoint = project(point, referenceLatitude);
  const projectedStart = project(start, referenceLatitude);
  const projectedEnd = project(end, referenceLatitude);
  const dx = projectedEnd[0] - projectedStart[0];
  const dy = projectedEnd[1] - projectedStart[1];
  const lengthSquared = dx * dx + dy * dy;
  const t = lengthSquared === 0
    ? 0
    : Math.max(0, Math.min(1, (
      (projectedPoint[0] - projectedStart[0]) * dx +
      (projectedPoint[1] - projectedStart[1]) * dy
    ) / lengthSquared));
  const nearest = [
    projectedStart[0] + t * dx,
    projectedStart[1] + t * dy
  ];
  const pointOnLine = unproject(nearest, referenceLatitude);
  return { distanceMeters: distance(point, pointOnLine), point: pointOnLine };
};

const intersectionPoint = (a, b, c, d) => {
  const cross = (first, second) => first[0] * second[1] - first[1] * second[0];
  const ab = [b[0] - a[0], b[1] - a[1]];
  const cd = [d[0] - c[0], d[1] - c[1]];
  const denominator = cross(ab, cd);
  if (Math.abs(denominator) < 1e-9) return null;

  const ac = [c[0] - a[0], c[1] - a[1]];
  const t = cross(ac, cd) / denominator;
  const u = cross(ac, ab) / denominator;
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;
  return [a[0] + t * ab[0], a[1] + t * ab[1]];
};

const nearestPointOnRoute = (point, route) => {
  let nearest = null;
  for (let index = 1; index < route.length; index += 1) {
    const start = route[index - 1];
    const end = route[index];
    const referenceLatitude = (point[1] + start[1] + end[1]) / 3;
    const candidate = nearestPointOnSegment(point, start, end, referenceLatitude);
    if (!nearest || candidate.distanceMeters < nearest.distanceMeters) nearest = candidate;
  }
  return nearest;
};

const nearestPointsBetweenLines = (route, affectedSegment) => {
  let nearest = null;
  for (let routeIndex = 1; routeIndex < route.length; routeIndex += 1) {
    const routeStart = route[routeIndex - 1];
    const routeEnd = route[routeIndex];
    for (let segmentIndex = 1; segmentIndex < affectedSegment.length; segmentIndex += 1) {
      const segmentStart = affectedSegment[segmentIndex - 1];
      const segmentEnd = affectedSegment[segmentIndex];
      const referenceLatitude = (
        routeStart[1] + routeEnd[1] + segmentStart[1] + segmentEnd[1]
      ) / 4;
      const projectedRouteStart = project(routeStart, referenceLatitude);
      const projectedRouteEnd = project(routeEnd, referenceLatitude);
      const projectedSegmentStart = project(segmentStart, referenceLatitude);
      const projectedSegmentEnd = project(segmentEnd, referenceLatitude);
      const crossing = intersectionPoint(
        projectedRouteStart,
        projectedRouteEnd,
        projectedSegmentStart,
        projectedSegmentEnd
      );

      if (crossing) {
        return {
          distanceMeters: 0,
          routePoint: unproject(crossing, referenceLatitude),
          hazardPoint: unproject(crossing, referenceLatitude)
        };
      }

      const candidates = [
        (() => {
          const result = nearestPointOnSegment(segmentStart, routeStart, routeEnd, referenceLatitude);
          return { ...result, routePoint: result.point, hazardPoint: segmentStart };
        })(),
        (() => {
          const result = nearestPointOnSegment(segmentEnd, routeStart, routeEnd, referenceLatitude);
          return { ...result, routePoint: result.point, hazardPoint: segmentEnd };
        })(),
        (() => {
          const result = nearestPointOnSegment(routeStart, segmentStart, segmentEnd, referenceLatitude);
          return { ...result, routePoint: routeStart, hazardPoint: result.point };
        })(),
        (() => {
          const result = nearestPointOnSegment(routeEnd, segmentStart, segmentEnd, referenceLatitude);
          return { ...result, routePoint: routeEnd, hazardPoint: result.point };
        })()
      ];
      const candidate = candidates.reduce((best, item) =>
        item.distanceMeters < best.distanceMeters ? item : best
      );
      if (!nearest || candidate.distanceMeters < nearest.distanceMeters) nearest = candidate;
    }
  }
  return nearest;
};

const getRouteHazardDistance = (route, report) => {
  if (!Array.isArray(route) || route.length < 2) return null;
  const segment = report.affected_segment?.coordinates;
  if (Array.isArray(segment) && segment.length >= 2) {
    const nearest = nearestPointsBetweenLines(route, segment);
    return nearest && { ...nearest, affectedSegment: segment };
  }

  const coordinates = report.location?.coordinates;
  if (!Array.isArray(coordinates) || coordinates.length !== 2) return null;
  const nearest = nearestPointOnRoute(coordinates, route);
  return nearest && {
    distanceMeters: nearest.distanceMeters,
    routePoint: nearest.point,
    hazardPoint: coordinates
  };
};

const isActiveConfirmedRoadReport = (report, now = Date.now()) => {
  if (report.verification_status !== 'OFFICIALLY_VERIFIED' ||
      !['verified', 'in_progress'].includes(report.status) || report.resolved_at) return false;
  const expiry = report.expires_at
    ? new Date(report.expires_at).getTime()
    : new Date(report.verified_at || report.createdAt || 0).getTime() + 12 * 60 * 60 * 1000;
  return expiry > now;
};

const isActiveUnconfirmedRoadReport = (report, now = Date.now()) =>
  report.verification_status === 'CORROBORATED' &&
  report.status === 'pending' &&
  !report.resolved_at &&
  new Date(report.expires_at || 0).getTime() > now &&
  new Date(report.createdAt || 0).getTime() >= now - CORROBORATION_WINDOW_MS;

const getDistinctReporterIds = (reports, now = Date.now()) => new Set(
  reports
    .filter((report) =>
      report.status === 'pending' &&
      ['UNVERIFIED', 'CORROBORATED'].includes(report.verification_status) &&
      !report.resolved_at &&
      new Date(report.expires_at || 0).getTime() > now &&
      new Date(report.createdAt || 0).getTime() >= now - CORROBORATION_WINDOW_MS
    )
    .map((report) => String(report.submitted_account_id || ''))
    .filter(Boolean)
);

const routeImpactForCandidates = (routes, reports, now = Date.now()) => {
  const confirmedReports = reports.filter((report) => isActiveConfirmedRoadReport(report, now));
  const unconfirmedReports = reports.filter((report) => isActiveUnconfirmedRoadReport(report, now));
  const candidates = routes.map((route, routeIndex) => {
    const matchingReports = (items) => items.flatMap((report) => {
      const closest = getRouteHazardDistance(route, report);
      if (!closest || closest.distanceMeters > ROUTE_PROXIMITY_METERS) return [];
      return [{
        ...report,
        route_point: closest.routePoint,
        hazard_point: closest.hazardPoint,
        route_distance_m: Math.round(closest.distanceMeters),
        ...(closest.affectedSegment ? { affected_segment: { ...report.affected_segment, coordinates: closest.affectedSegment } } : {})
      }];
    });
    const confirmedHazards = matchingReports(confirmedReports);
    return {
      route_index: routeIndex,
      confirmed_hazards: confirmedHazards,
      unconfirmed_warnings: matchingReports(unconfirmedReports)
    };
  });
  const safeCandidate = candidates.find((candidate) => candidate.confirmed_hazards.length === 0);
  return {
    routes: candidates,
    selected_route_index: safeCandidate?.route_index ?? (candidates.length ? candidates[0].route_index : null),
    no_hazardous_alternative: !safeCandidate && candidates.length > 0
  };
};

module.exports = {
  CORROBORATION_DISTANCE_METERS,
  CORROBORATION_WINDOW_MS,
  ROUTE_PROXIMITY_METERS,
  distance,
  getDistinctReporterIds,
  getRouteHazardDistance,
  isActiveConfirmedRoadReport,
  isActiveUnconfirmedRoadReport,
  routeImpactForCandidates
};
