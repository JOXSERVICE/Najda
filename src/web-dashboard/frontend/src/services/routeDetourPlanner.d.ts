export interface BypassViaPointPair {
  side: number;
  offset_m: number;
  before: [number, number];
  after: [number, number];
}

export function buildBypassViaPointPairs(
  route: [number, number][],
  hazardPoint: [number, number],
  offsetsMeters?: number[],
  alongRouteMeters?: number
): BypassViaPointPair[];

export function selectFastestHazardFreeDetour<
  Route extends { duration: number },
  Impact extends { route_index: number; confirmed_hazards: unknown[]; unconfirmed_warnings: unknown[] }
>(
  routes: Route[],
  impacts: Impact[]
): { route: Route; impact: Impact } | null;
