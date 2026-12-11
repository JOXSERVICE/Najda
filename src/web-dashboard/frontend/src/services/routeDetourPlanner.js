const METERS_PER_DEGREE = 111320;

const distanceMeters = (left, right) => {
  const latitude = (left[0] + right[0]) / 2 * Math.PI / 180;
  const north = (right[0] - left[0]) * METERS_PER_DEGREE;
  const east = (right[1] - left[1]) * METERS_PER_DEGREE * Math.cos(latitude);
  return Math.hypot(north, east);
};

const pointAtDistance = (route, startIndex, direction, targetMeters) => {
  let distance = 0;
  let index = startIndex;
  while (index + direction >= 0 && index + direction < route.length) {
    const nextIndex = index + direction;
    const segmentLength = distanceMeters(route[index], route[nextIndex]);
    if (distance + segmentLength >= targetMeters) {
      const ratio = (targetMeters - distance) / segmentLength;
      return [
        route[index][0] + (route[nextIndex][0] - route[index][0]) * ratio,
        route[index][1] + (route[nextIndex][1] - route[index][1]) * ratio
      ];
    }
    distance += segmentLength;
    index = nextIndex;
  }
  return null;
};

const offsetPoint = (point, normal, meters) => {
  const latitudeRadians = point[0] * Math.PI / 180;
  return [
    point[0] + normal[1] * meters / METERS_PER_DEGREE,
    point[1] + normal[0] * meters / (METERS_PER_DEGREE * Math.cos(latitudeRadians))
  ];
};

export const buildBypassViaPointPairs = (
  route,
  hazardPoint,
  offsetsMeters = [180, 350, 600],
  alongRouteMeters = 300
) => {
  if (!Array.isArray(route) || route.length < 3) return [];
  let nearestIndex = 0;
  for (let index = 1; index < route.length; index += 1) {
    if (distanceMeters(route[index], hazardPoint) < distanceMeters(route[nearestIndex], hazardPoint)) {
      nearestIndex = index;
    }
  }
  const before = pointAtDistance(route, nearestIndex, -1, alongRouteMeters);
  const after = pointAtDistance(route, nearestIndex, 1, alongRouteMeters);
  if (!before || !after) return [];

  const latitudeRadians = ((before[0] + after[0]) / 2) * Math.PI / 180;
  const east = (after[1] - before[1]) * METERS_PER_DEGREE * Math.cos(latitudeRadians);
  const north = (after[0] - before[0]) * METERS_PER_DEGREE;
  const length = Math.hypot(east, north);
  if (!length) return [];
  const normal = [-north / length, east / length];

  return offsetsMeters.flatMap((offset) => [-1, 1].map((side) => ({
    side,
    offset_m: offset,
    before: offsetPoint(before, normal, offset * side),
    after: offsetPoint(after, normal, offset * side)
  })));
};

export const selectFastestHazardFreeDetour = (routes, impacts) => {
  const candidates = routes.flatMap((route, index) => {
    const impact = impacts.find((item) => item.route_index === index);
    if (!impact || impact.confirmed_hazards.length > 0) return [];
    return [{ route, impact }];
  });
  candidates.sort((left, right) => left.route.duration - right.route.duration);
  return candidates[0] || null;
};
