import { useEffect, useRef } from 'react';
import { useNavigate } from '@tanstack/react-router';

import type { ActiveWaypoint } from '@/components/types';
import { useCommonStore } from '@/stores/common-store';
import { useDirectionsStore, type Waypoint } from '@/stores/directions-store';
import {
  useWorkspaceStore,
  type ProjectRoute,
  type RouteSnapshot,
} from '@/stores/workspace-store';
import { useDirectionsQuery } from '@/hooks/use-directions-queries';
import { router } from '@/routes';

/**
 * Read once at startup: the permalink hook rewrites `wps` from the store
 * right away, so by the time effects run it may already be gone.
 */
const openedFromSharedLink =
  typeof window !== 'undefined' &&
  new URL(window.location.href).searchParams.has('wps');

/** Once per page load, also under StrictMode's double effects */
let startupTabOpened = false;

/** The state of the app as it would be saved into the active route. */
const captureRouteSnapshot = (): RouteSnapshot => {
  const { activeRouteId, routes } = useWorkspaceStore.getState();
  return {
    profile: router.state.location.search.profile ?? 'bicycle',
    truckId:
      routes.find((route) => route.id === activeRouteId)?.truckId ?? null,
    waypoints: useDirectionsStore
      .getState()
      .waypoints.flatMap((waypoint) =>
        waypoint.geocodeResults.filter(
          (geocodeResult) => geocodeResult.selected
        )
      ),
    settings: useCommonStore.getState().settings,
  };
};

/** Opens a new tab with an empty route, keeping profile, truck and settings. */
export const createBlankRoute = () =>
  useWorkspaceStore
    .getState()
    .createRoute({ ...captureRouteSnapshot(), waypoints: [] });

const toEditorWaypoints = (savedWaypoints: ActiveWaypoint[]): Waypoint[] => {
  const editorWaypoints: Waypoint[] = savedWaypoints.map(
    (savedWaypoint, index) => ({
      id: String(index),
      userInput: savedWaypoint.title,
      geocodeResults: [{ ...savedWaypoint, selected: true }],
    })
  );
  // The editor always shows at least a start and an end field
  while (editorWaypoints.length < 2) {
    editorWaypoints.push({
      id: String(editorWaypoints.length),
      userInput: '',
      geocodeResults: [],
    });
  }
  return editorWaypoints;
};

/**
 * Keeps the active route tab and the app state in step: switching tabs loads
 * the route into the stores and URL, and every change of waypoints, settings
 * or profile is saved back into the active route. Must live in an
 * always-mounted component (RoutePlanner), like the permalink hooks.
 */
export const useActiveRouteSync = () => {
  const activeRouteId = useWorkspaceStore((state) => state.activeRouteId);
  const navigate = useNavigate({ from: '/$activeTab' });
  const { refetch: refetchDirections } = useDirectionsQuery();
  /** The route whose state the app currently shows */
  const shownRouteId = useRef<string | null>(null);
  const isLoadingRoute = useRef(false);

  // On page load a shared link (wps) opens in a new tab instead of
  // overwriting the last active route
  useEffect(() => {
    if (startupTabOpened) return;
    startupTabOpened = true;
    const { routes, activeRouteId: restoredRouteId } =
      useWorkspaceStore.getState();
    const hasRestorableRoute = routes.some(
      (route) => route.id === restoredRouteId
    );
    if (openedFromSharedLink || !hasRestorableRoute) {
      shownRouteId.current = useWorkspaceStore
        .getState()
        .createRoute(
          captureRouteSnapshot(),
          openedFromSharedLink ? 'Shared route' : undefined
        );
    }
  }, []);

  useEffect(() => {
    // Read from the store: the startup effect may have just changed it
    const { routes, activeRouteId: currentRouteId } =
      useWorkspaceStore.getState();
    if (currentRouteId === shownRouteId.current) return;

    // Closing the last tab opens a fresh one, as a browser does
    if (currentRouteId === null) {
      createBlankRoute();
      return;
    }
    const routeToShow = routes.find((route) => route.id === currentRouteId);
    if (!routeToShow) return;
    shownRouteId.current = currentRouteId;
    void showRoute(routeToShow);

    async function showRoute(route: ProjectRoute) {
      isLoadingRoute.current = true;
      try {
        useDirectionsStore.getState().clearRoutes();
        useCommonStore.getState().loadSettings(route.settings);
        useDirectionsStore
          .getState()
          .setWaypoint(toEditorWaypoints(route.waypoints));
        // The directions query reads the profile from the router
        await navigate({
          search: (prev) => ({ ...prev, profile: route.profile }),
          hash: true,
          replace: true,
        });
      } finally {
        isLoadingRoute.current = false;
      }
      if (route.waypoints.length >= 2) refetchDirections();
    }
  }, [activeRouteId, navigate, refetchDirections]);

  // Autosave into the route on screen
  useEffect(() => {
    const saveShownRoute = () => {
      if (isLoadingRoute.current || !shownRouteId.current) return;
      // The truck is set explicitly (useApplyTruck), never autosaved
      const { profile, waypoints, settings } = captureRouteSnapshot();
      useWorkspaceStore
        .getState()
        .updateRoute(shownRouteId.current, { profile, waypoints, settings });
    };
    const unsubscribers = [
      useCommonStore.subscribe((state, previousState) => {
        if (state.settings !== previousState.settings) saveShownRoute();
      }),
      useDirectionsStore.subscribe((state, previousState) => {
        if (state.waypoints !== previousState.waypoints) saveShownRoute();
      }),
      router.subscribe('onResolved', saveShownRoute),
    ];
    return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
  }, []);
};
