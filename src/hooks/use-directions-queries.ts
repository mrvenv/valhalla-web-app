import { useRestartableQuery } from '@/hooks/use-restartable-query';
import { toast } from 'sonner';

import type {
  ActiveWaypoint,
  ParsedDirectionsGeometry,
  ValhallaRouteResponse,
} from '@/components/types';
import {
  getValhallaUrl,
  buildDirectionsRequest,
  parseDirectionsGeometry,
  showValhallaWarnings,
  getValhallaHeaders,
  buildFuelEstimateRequest,
  splitRouteAtWaypoints,
} from '@/utils/valhalla';
import { getOriginalBaseUrl } from '@/utils/base-url';
import { forward_geocode, parseGeocodeResponse } from '@/utils/nominatim';
import { filterProfileSettings } from '@/utils/filter-profile-settings';
import { getDirectionsLanguage } from '@/utils/directions-language';
import { useCommonStore } from '@/stores/common-store';
import { useDirectionsStore, type Waypoint } from '@/stores/directions-store';
import { router } from '@/routes';

const getActiveWaypoints = (waypoints: Waypoint[]): ActiveWaypoint[] =>
  waypoints.flatMap((wp) => wp.geocodeResults.filter((r) => r.selected));

async function fetchRoute(
  baseUrl: string,
  params: URLSearchParams,
  signal: AbortSignal
): Promise<ParsedDirectionsGeometry> {
  const response = await fetch(`${baseUrl}/route?${params}`, {
    headers: getValhallaHeaders(baseUrl),
    signal,
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    let error_msg = errorData.error || 'Could not fetch resource';

    // Append context for route-specific error
    if (errorData.error_code === 154) {
      error_msg += ` for route.`;
    }

    throw new Error(error_msg);
  }

  const routeResponse: ValhallaRouteResponse = await response.json();

  // Parse geometry for main route
  (routeResponse as ParsedDirectionsGeometry).decodedGeometry =
    parseDirectionsGeometry(routeResponse);

  // Parse geometry for alternates
  routeResponse.alternates?.forEach((alternate, i) => {
    if (alternate) {
      (
        routeResponse.alternates![i] as ParsedDirectionsGeometry
      ).decodedGeometry = parseDirectionsGeometry(alternate);
    }
  });

  return routeResponse as ParsedDirectionsGeometry;
}

/**
 * The comparison route is best-effort: a failure on the original server is
 * reported but must not hide the route from the main server.
 */
async function fetchComparisonRoute(
  params: URLSearchParams,
  signal: AbortSignal
) {
  try {
    return await fetchRoute(getOriginalBaseUrl(), params, signal);
  } catch (error) {
    if (signal.aborted) return null;
    toast.warning('Original Valhalla', {
      description:
        error instanceof Error ? error.message : 'Comparison route failed',
      position: 'bottom-center',
      duration: 5000,
      closeButton: true,
    });
    return null;
  }
}

/** A partial match would understate fuel, so it is dropped instead. */
const MAX_TRACED_LENGTH_DEVIATION = 0.02;

/**
 * The original server has no fuel model, so its route is snapped onto the main
 * server and costed there. Best-effort like the comparison route itself.
 */
async function traceRoutePart(
  routePart: number[][],
  directionsRequest: { costing: string; costing_options: object },
  signal: AbortSignal
): Promise<ValhallaRouteResponse> {
  const response = await fetch(`${getValhallaUrl()}/trace_route`, {
    method: 'POST',
    headers: getValhallaHeaders(),
    signal,
    body: JSON.stringify(
      buildFuelEstimateRequest(routePart, directionsRequest)
    ),
  });
  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(errorData.error || 'Could not estimate fuel');
  }
  return response.json();
}

async function fetchComparisonFuel(
  comparisonRoute: ParsedDirectionsGeometry,
  directionsRequest: {
    costing: string;
    costing_options: object;
    locations: { lat: number; lon: number }[];
  },
  signal: AbortSignal
): Promise<number | undefined> {
  try {
    const routeParts = splitRouteAtWaypoints(
      comparisonRoute.decodedGeometry,
      directionsRequest.locations
    );
    const tracedParts = await Promise.all(
      routeParts.map((routePart) =>
        traceRoutePart(routePart, directionsRequest, signal)
      )
    );
    const tracedSummaries = tracedParts.map(
      (tracedPart) => tracedPart.trip.summary
    );
    const tracedLength = tracedSummaries.reduce(
      (totalLength, summary) => totalLength + summary.length,
      0
    );
    const originalLength = comparisonRoute.trip.summary.length;
    if (
      Math.abs(tracedLength - originalLength) >
      originalLength * MAX_TRACED_LENGTH_DEVIATION
    ) {
      throw new Error(
        `Only ${tracedLength.toFixed(1)} of ${originalLength.toFixed(1)} km could be matched`
      );
    }
    if (tracedSummaries.some((summary) => summary.fuel === undefined)) {
      return undefined;
    }
    return tracedSummaries.reduce(
      (totalFuel, summary) => totalFuel + (summary.fuel ?? 0),
      0
    );
  } catch (error) {
    if (signal.aborted) return undefined;
    toast.warning('Fuel of the original route', {
      description: error instanceof Error ? error.message : 'Estimate failed',
      position: 'bottom-center',
      duration: 5000,
      closeButton: true,
    });
    return undefined;
  }
}

async function fetchDirections(signal: AbortSignal) {
  const waypoints = useDirectionsStore.getState().waypoints;
  const profile = router.state.location.search.profile;
  const {
    dateTime,
    settings: rawSettings,
    compareMode,
  } = useCommonStore.getState();

  const activeWaypoints = getActiveWaypoints(waypoints);
  if (activeWaypoints.length < 2) {
    return null;
  }

  const settings = filterProfileSettings(profile || 'bicycle', rawSettings);
  const language = getDirectionsLanguage();

  const valhallaRequest = buildDirectionsRequest({
    profile: profile || 'bicycle',
    activeWaypoints,
    // @ts-expect-error todo: initial settings and filtered settings types mismatch
    settings,
    dateTime,
    language,
  });
  const params = new URLSearchParams({
    json: JSON.stringify(valhallaRequest.json),
  });

  const [mainRoute, comparisonRoute] = await Promise.all([
    fetchRoute(getValhallaUrl(), params, signal),
    compareMode ? fetchComparisonRoute(params, signal) : null,
  ]);

  if (
    comparisonRoute &&
    mainRoute.trip.summary.fuel !== undefined &&
    comparisonRoute.trip.summary.fuel === undefined
  ) {
    comparisonRoute.trip.summary.fuel = await fetchComparisonFuel(
      comparisonRoute,
      valhallaRequest.json,
      signal
    );
  }

  signal.throwIfAborted();
  showValhallaWarnings(mainRoute.trip.warnings);

  return { mainRoute, comparisonRoute };
}

const DIRECTIONS_QUERY_KEY = ['directions'];

export function useDirectionsQuery() {
  const showLoading = useCommonStore((state) => state.showLoading);
  const zoomTo = useCommonStore((state) => state.zoomTo);
  const receiveRouteResults = useDirectionsStore(
    (state) => state.receiveRouteResults
  );
  const clearRoutes = useDirectionsStore((state) => state.clearRoutes);

  return useRestartableQuery(DIRECTIONS_QUERY_KEY, async ({ signal }) => {
    showLoading(true);
    try {
      const routes = await fetchDirections(signal);
      if (routes) {
        receiveRouteResults({
          data: routes.mainRoute,
          comparison: routes.comparisonRoute,
        });
        zoomTo(routes.mainRoute.decodedGeometry);
      }
      return routes;
    } catch (error) {
      // Superseded by a newer request: leave its results and spinner alone
      if (signal.aborted) throw error;
      clearRoutes();
      if (error instanceof Error) {
        toast.warning('Error', {
          description: error.message,
          position: 'bottom-center',
          duration: 5000,
          closeButton: true,
        });
      }
      throw error;
    } finally {
      if (!signal.aborted) setTimeout(() => showLoading(false), 500);
    }
  });
}

export function useSetWaypointFromCoords() {
  const receiveGeocodeResults = useDirectionsStore(
    (state) => state.receiveGeocodeResults
  );
  const updateTextInput = useDirectionsStore((state) => state.updateTextInput);
  const addEmptyWaypointToEnd = useDirectionsStore(
    (state) => state.addEmptyWaypointToEnd
  );
  const updatePlaceholderAddressAtIndex = useDirectionsStore(
    (state) => state.updatePlaceholderAddressAtIndex
  );

  const setWaypointFromCoords = async (
    lng: number,
    lat: number,
    index: number,
    options?: { isPermalink?: boolean }
  ) => {
    // For permalink loading, add waypoint if needed
    if (options?.isPermalink) {
      const waypointCount = useDirectionsStore.getState().waypoints.length;
      const missingWaypoints = index + 1 - waypointCount;

      for (let i = 0; i < missingWaypoints; i++) {
        addEmptyWaypointToEnd();
      }
    }

    // Set placeholder immediately
    updatePlaceholderAddressAtIndex(index, lng, lat);

    const lngLat: [number, number] = [lng, lat];
    const address: ActiveWaypoint = {
      title: `${lng.toFixed(6)}, ${lat.toFixed(6)}`,
      key: 0,
      selected: true,
      addresslnglat: lngLat,
      sourcelnglat: lngLat,
      displaylnglat: lngLat,
      addressindex: 0,
    };
    const addresses = [address];
    receiveGeocodeResults({ addresses, index });
    updateTextInput({
      inputValue: address.title,
      index,
      addressindex: 0,
    });
    return addresses;
  };

  return { setWaypointFromCoords };
}

async function fetchForwardGeocode(
  userInput: string,
  lngLat?: [number, number]
): Promise<ActiveWaypoint[]> {
  if (lngLat) {
    return [
      {
        title: lngLat.toString(),
        key: 0,
        selected: false,
        addresslnglat: lngLat,
        sourcelnglat: lngLat,
        displaylnglat: lngLat,
        addressindex: 0,
      },
    ];
  }

  const response = await forward_geocode(userInput);
  const addresses = parseGeocodeResponse(response.data);

  if (addresses.length === 0) {
    toast.warning('No addresses', {
      description: 'Sorry, no addresses can be found.',
      position: 'bottom-center',
      duration: 5000,
      closeButton: true,
    });
  }

  return addresses as ActiveWaypoint[];
}

export function useForwardGeocodeDirections() {
  const receiveGeocodeResults = useDirectionsStore(
    (state) => state.receiveGeocodeResults
  );

  const forwardGeocode = async (
    userInput: string,
    index: number,
    lngLat?: [number, number]
  ) => {
    try {
      const addresses = await fetchForwardGeocode(userInput, lngLat);
      receiveGeocodeResults({
        addresses,
        index,
      });
      return addresses;
    } catch (error) {
      console.error('Forward geocode error:', error);
      throw error;
    }
  };

  return { forwardGeocode };
}
