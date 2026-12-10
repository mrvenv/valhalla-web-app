import type { Profile } from '@/stores/common-store';
import { decode } from './polyline';
import { toast } from 'sonner';
import type {
  ActiveWaypoint,
  ActiveWaypoints,
  IsochronesRequestParams,
  Settings,
  ValhallaWarning,
} from '@/components/types';
import {
  getBaseUrl,
  getDefaultBaseUrl,
  getOriginalBaseUrl,
  normalizeBaseUrl,
} from './base-url';

export const getValhallaUrl = () => getBaseUrl();

/**
 * X-Client-Id is only meant for the configured servers (the default one and the
 * original one used for comparison). A custom header forces a CORS preflight,
 * which a bare valhalla_service answers with 405, so requests to any other
 * server (e.g. localhost) are kept preflight-free.
 */
export const getValhallaHeaders = (
  baseUrl: string = getBaseUrl()
): Record<string, string> => {
  const knownServers = [getDefaultBaseUrl(), getOriginalBaseUrl()].map(
    normalizeBaseUrl
  );
  return knownServers.includes(normalizeBaseUrl(baseUrl))
    ? { 'X-Client-Id': import.meta.env.VITE_CLIENT_ID ?? 'unknown-web-app' }
    : {};
};

export const buildLocateRequest = (
  latLng: { lat: number; lng: number },
  profile: Profile
) => {
  let valhalla_profile = profile;
  if (profile === 'car') {
    valhalla_profile = 'auto';
  }
  return {
    costing: valhalla_profile,
    locations: [{ lat: latLng.lat, lon: latLng.lng }],
  };
};

export const buildHeightRequest = (latLngs: [number, number][]) => {
  const shape = [];
  for (const latLng of latLngs) {
    shape.push({ lat: latLng[0], lon: latLng[1] });
  }
  return {
    range: latLngs.length > 1,
    shape,
    id: 'valhalla_height',
  };
};

export const buildDirectionsRequest = ({
  profile,
  activeWaypoints,
  settings,
  dateTime,
  language,
}: {
  profile: Profile;
  activeWaypoints: ActiveWaypoints;
  settings: Settings;
  dateTime: { type: number; value: string };
  language: string;
}) => {
  let valhalla_profile = profile;

  if (profile === 'car') {
    valhalla_profile = 'auto';
  }

  const req = {
    json: {
      costing: valhalla_profile,
      costing_options: {
        [valhalla_profile]: { ...settings.costing },
      },
      exclude_polygons: settings.directions.exclude_polygons,
      locations: makeLocations(activeWaypoints),
      units: 'kilometers',
      elevation_interval: 30,
      alternates: settings.directions.alternates,
      id: 'valhalla_directions',
      language,
    },
  };

  if (dateTime.type > -1) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (req.json as any).date_time = dateTime;
  }
  return req;
};

export const buildOptimizedRouteRequest = ({
  profile,
  activeWaypoints,
  settings,
  language,
}: {
  profile: Profile;
  activeWaypoints: ActiveWaypoints;
  settings: Settings;
  language: string;
}) => {
  let valhalla_profile = profile;
  if (profile === 'car') {
    valhalla_profile = 'auto';
  }
  const req = {
    json: {
      costing: valhalla_profile,
      costing_options: {
        [valhalla_profile]: { ...settings.costing },
      },
      locations: makeLocations(activeWaypoints),
      units: 'kilometers',
      elevation_interval: 30,
      id: 'valhalla_optimized_route',
      language,
    },
  };
  return req;
};

export const parseDirectionsGeometry = (data: {
  trip: { legs: { shape: string }[] };
}) => {
  const coordinates: number[][] = [];

  for (const feat of data.trip.legs) {
    coordinates.push(...decode(feat.shape, 6));
  }

  return coordinates;
};

/**
 * Map matching treats two consecutive points further apart than its
 * breakage_distance (2 km by default, capped by the server) as a break, and
 * /trace_route then silently returns only the trip up to the first break. A
 * route's shape has no points along long straight segments, so it is
 * densified to stay well below that distance.
 */
const MAX_TRACE_POINT_GAP_METERS = 1000;

const EARTH_RADIUS_METERS = 6_371_000;

/** Equirectangular approximation: plenty for gaps of a few kilometers. */
const approximateDistanceMeters = (
  fromLat: number,
  fromLon: number,
  toLat: number,
  toLon: number
) => {
  const toRadians = Math.PI / 180;
  const meanLat = ((fromLat + toLat) / 2) * toRadians;
  const deltaX = (toLon - fromLon) * toRadians * Math.cos(meanLat);
  const deltaY = (toLat - fromLat) * toRadians;
  return Math.hypot(deltaX, deltaY) * EARTH_RADIUS_METERS;
};

export const densifyRouteGeometry = (
  routeGeometry: number[][],
  maxGapMeters = MAX_TRACE_POINT_GAP_METERS
) => {
  const densified = routeGeometry.slice(0, 1);
  for (let index = 1; index < routeGeometry.length; index++) {
    const [fromLat = 0, fromLon = 0] = routeGeometry[index - 1] ?? [];
    const [toLat = 0, toLon = 0] = routeGeometry[index] ?? [];
    const gapMeters = approximateDistanceMeters(fromLat, fromLon, toLat, toLon);
    const segmentCount = Math.ceil(gapMeters / maxGapMeters);
    for (let step = 1; step < segmentCount; step++) {
      const fraction = step / segmentCount;
      densified.push([
        fromLat + (toLat - fromLat) * fraction,
        fromLon + (toLon - fromLon) * fraction,
      ]);
    }
    densified.push([toLat, toLon]);
  }
  return densified;
};

/**
 * Map matching cannot follow a route that turns back on itself, which happens
 * at waypoints (e.g. in a dead end), and /trace_route then silently returns
 * only the trip up to there. The route is therefore split at the shape point
 * nearest to each intermediate waypoint, so every part is matched on its own.
 * The search only moves forward, so a route passing a place twice is split
 * at the right visit.
 */
export const splitRouteAtWaypoints = (
  routeGeometry: number[][],
  waypoints: { lat: number; lon: number }[]
) => {
  const splitIndices: number[] = [];
  let searchFrom = 0;
  for (const { lat, lon } of waypoints.slice(1, -1)) {
    let nearestIndex = searchFrom;
    let nearestMeters = Infinity;
    for (let index = searchFrom; index < routeGeometry.length; index++) {
      const [pointLat = 0, pointLon = 0] = routeGeometry[index] ?? [];
      const meters = approximateDistanceMeters(lat, lon, pointLat, pointLon);
      if (meters < nearestMeters) {
        nearestMeters = meters;
        nearestIndex = index;
      }
    }
    splitIndices.push(nearestIndex);
    searchFrom = nearestIndex;
  }

  const boundaries = [0, ...splitIndices, routeGeometry.length - 1];
  return boundaries
    .slice(1)
    .map((end, part) => routeGeometry.slice(boundaries[part], end + 1))
    .filter((routePart) => routePart.length > 1);
};

/**
 * Map-matches a route computed by another server onto this server's graph,
 * so its fuel is estimated with the same costing as the main route.
 */
export const buildFuelEstimateRequest = (
  routeGeometry: number[][],
  directionsRequest: { costing: string; costing_options: object }
) => ({
  shape: densifyRouteGeometry(routeGeometry).map(([lat, lon]) => ({
    lat,
    lon,
  })),
  shape_match: 'map_snap',
  costing: directionsRequest.costing,
  costing_options: directionsRequest.costing_options,
  units: 'kilometers',
  directions_type: 'none',
});

export const buildIsochronesRequest = ({
  profile,
  center,
  settings,
  denoise,
  generalize,
  maxRange,
  interval,
}: IsochronesRequestParams) => {
  let valhalla_profile = profile;

  if (profile === 'car') {
    valhalla_profile = 'auto';
  }

  return {
    json: {
      polygons: true,
      denoise,
      generalize,
      show_locations: true,
      costing: valhalla_profile,
      costing_options: {
        [valhalla_profile]: { ...settings.costing },
      },
      contours: makeContours({ maxRange, interval }),
      locations: makeLocations([center as ActiveWaypoint]),
      units: 'kilometers',
      id: `valhalla_isochrones_lonlat_${center.displaylnglat.toString()}_range_${maxRange.toString()}_interval_${interval.toString()}`,
    },
  };
};

export const makeContours = ({
  maxRange,
  interval,
}: {
  maxRange: number;
  interval: number;
}) => {
  let contours = [];
  while (maxRange > 0) {
    contours.push({ time: maxRange });
    maxRange -= interval;
  }
  contours = contours.reverse();
  return contours;
};

export const makeLocations = (waypoints: ActiveWaypoint[]) => {
  const locations = [];
  for (const [idx, waypoint] of waypoints.entries()) {
    const type = [0, waypoints.length - 1].includes(idx) ? 'break' : 'via';
    locations.push({
      lon: waypoint.displaylnglat[0],
      lat: waypoint.displaylnglat[1],
      type: type,
    });
  }

  return locations;
};

export function showValhallaWarnings(warnings?: ValhallaWarning[]) {
  if (!warnings?.length) return;
  for (const warning of warnings) {
    toast.warning(`Warning (code ${warning.code})`, {
      description: warning.text,
      position: 'bottom-center',
      duration: 5000,
      closeButton: true,
    });
  }
}
