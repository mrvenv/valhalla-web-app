import { create } from 'zustand';
import { devtools, persist } from 'zustand/middleware';
import { immer } from 'zustand/middleware/immer';
import { z } from 'zod';

import type { ActiveWaypoint, PossibleSettings } from '@/components/types';
import { profileEnum, type Profile } from '@/stores/common-store';
import {
  BUILT_IN_TRUCKS,
  TRUCK_NUMERIC_PARAMS,
  isBuiltInTruck,
  type TruckPreset,
} from '@/utils/truck-presets';

/** A route of the project; open routes are shown as tabs. */
export interface ProjectRoute {
  id: string;
  name: string;
  updatedAt: string;
  profile: Profile;
  truckId: string | null;
  /** Only the selected geocode result of each waypoint */
  waypoints: ActiveWaypoint[];
  /** Full costing settings, incl. route preferences such as fuel_weight */
  settings: PossibleSettings;
}

export type RouteSnapshot = Pick<
  ProjectRoute,
  'profile' | 'truckId' | 'waypoints' | 'settings'
>;

interface WorkspaceState {
  /** User-made trucks; the built-in ones live in code */
  customTrucks: TruckPreset[];
  routes: ProjectRoute[];
  openRouteIds: string[];
  activeRouteId: string | null;
}

interface WorkspaceActions {
  saveTruck: (truck: TruckPreset) => void;
  deleteTruck: (truckId: string) => void;
  /** Creates a route, opens it in a new tab and activates it */
  createRoute: (snapshot: RouteSnapshot, name?: string) => string;
  /** Autosave of the active tab; no-op for unknown ids */
  updateRoute: (
    routeId: string,
    changes: Partial<Omit<ProjectRoute, 'id'>>
  ) => void;
  deleteRoute: (routeId: string) => void;
  openRoute: (routeId: string) => void;
  closeRoute: (routeId: string) => void;
  importWorkspace: (workspaceFile: WorkspaceFile) => void;
}

/** crypto.randomUUID() needs a secure context, which a LAN deployment lacks. */
export const createWorkspaceId = (prefix: string) =>
  `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

const truckSpecsSchema = z.object({
  ...Object.fromEntries(
    TRUCK_NUMERIC_PARAMS.map((param) => [param, z.number()])
  ),
  hazmat: z.boolean(),
}) as unknown as z.ZodType<TruckPreset['specs']>;

const truckPresetSchema = z.object({
  id: z.string(),
  name: z.string(),
  specs: truckSpecsSchema,
});

const lngLatSchema = z.tuple([z.number(), z.number()]);

const projectRouteSchema = z.object({
  id: z.string(),
  name: z.string(),
  updatedAt: z.string(),
  profile: profileEnum,
  truckId: z.string().nullable(),
  waypoints: z.array(
    z.object({
      title: z.string(),
      description: z.string().optional(),
      selected: z.boolean().optional(),
      addresslnglat: lngLatSchema.optional(),
      sourcelnglat: lngLatSchema.optional(),
      displaylnglat: lngLatSchema,
      key: z.number(),
      addressindex: z.number(),
    })
  ),
  settings: z.record(z.string(), z.unknown()),
});

export const WORKSPACE_FILE_KIND = 'valhalla-web-project';

const workspaceFileSchema = z.object({
  kind: z.literal(WORKSPACE_FILE_KIND),
  version: z.literal(2),
  exportedAt: z.string(),
  trucks: z.array(truckPresetSchema),
  routes: z.array(projectRouteSchema),
});

export interface WorkspaceFile {
  kind: typeof WORKSPACE_FILE_KIND;
  version: 2;
  exportedAt: string;
  /** All trucks, the built-in ones included */
  trucks: TruckPreset[];
  routes: ProjectRoute[];
}

/** Throws a ZodError when the file is not a project export. */
export const parseWorkspaceFile = (fileContent: unknown): WorkspaceFile =>
  // Settings are kept as-is: unknown keys are simply not sent to Valhalla
  workspaceFileSchema.parse(fileContent) as unknown as WorkspaceFile;

/** Replaces entries with the same id, appends the rest. */
const mergeById = <Entry extends { id: string }>(
  existing: Entry[],
  incoming: Entry[]
) => [
  ...existing.filter(
    (entry) => !incoming.some((imported) => imported.id === entry.id)
  ),
  ...incoming,
];

const nextRouteName = (routes: ProjectRoute[]) => {
  let number = routes.length + 1;
  while (routes.some((route) => route.name === `Route ${number}`)) number++;
  return `Route ${number}`;
};

export const useWorkspaceStore = create<WorkspaceState & WorkspaceActions>()(
  devtools(
    persist(
      immer((set, get) => ({
        customTrucks: [],
        routes: [],
        openRouteIds: [],
        activeRouteId: null,

        saveTruck: (truck) =>
          set((state) => {
            state.customTrucks = mergeById(state.customTrucks, [truck]);
          }),
        deleteTruck: (truckId) =>
          set((state) => {
            state.customTrucks = state.customTrucks.filter(
              (truck) => truck.id !== truckId
            );
            for (const route of state.routes) {
              if (route.truckId === truckId) route.truckId = null;
            }
          }),
        createRoute: (snapshot, name) => {
          const routeId = createWorkspaceId('route');
          set((state) => {
            state.routes.push({
              id: routeId,
              name: name ?? nextRouteName(get().routes),
              updatedAt: new Date().toISOString(),
              ...snapshot,
            });
            state.openRouteIds.push(routeId);
            state.activeRouteId = routeId;
          });
          return routeId;
        },
        updateRoute: (routeId, changes) =>
          set((state) => {
            const route = state.routes.find(
              (candidate) => candidate.id === routeId
            );
            if (!route) return;
            Object.assign(route, changes, {
              updatedAt: new Date().toISOString(),
            });
          }),
        deleteRoute: (routeId) => {
          get().closeRoute(routeId);
          set((state) => {
            state.routes = state.routes.filter((route) => route.id !== routeId);
          });
        },
        openRoute: (routeId) =>
          set((state) => {
            if (!state.openRouteIds.includes(routeId)) {
              state.openRouteIds.push(routeId);
            }
            state.activeRouteId = routeId;
          }),
        closeRoute: (routeId) =>
          set((state) => {
            const tabIndex = state.openRouteIds.indexOf(routeId);
            if (tabIndex === -1) return;
            state.openRouteIds.splice(tabIndex, 1);
            if (state.activeRouteId === routeId) {
              // Like a browser: activate the tab that took its place
              state.activeRouteId =
                state.openRouteIds[
                  Math.min(tabIndex, state.openRouteIds.length - 1)
                ] ?? null;
            }
          }),
        importWorkspace: (workspaceFile) =>
          set((state) => {
            state.customTrucks = mergeById(
              state.customTrucks,
              workspaceFile.trucks.filter((truck) => !isBuiltInTruck(truck.id))
            );
            state.routes = mergeById(state.routes, workspaceFile.routes);
          }),
      })),
      {
        name: 'valhalla_workspace',
        version: 2,
        // v1 had saved routes without tabs and a global active truck
        migrate: (persistedState, version) => {
          if (version >= 2) return persistedState as WorkspaceState;
          const legacyState = persistedState as {
            customTrucks?: TruckPreset[];
            savedRoutes?: (Omit<ProjectRoute, 'updatedAt'> & {
              savedAt: string;
            })[];
          };
          return {
            customTrucks: legacyState.customTrucks ?? [],
            routes: (legacyState.savedRoutes ?? []).map(
              ({ savedAt, ...route }) => ({ ...route, updatedAt: savedAt })
            ),
            openRouteIds: [],
            activeRouteId: null,
          };
        },
      }
    ),
    { name: 'workspace' }
  )
);

export const useActiveRoute = () =>
  useWorkspaceStore((state) =>
    state.routes.find((route) => route.id === state.activeRouteId)
  );

export const buildWorkspaceFile = (): WorkspaceFile => {
  const { customTrucks, routes } = useWorkspaceStore.getState();
  return {
    kind: WORKSPACE_FILE_KIND,
    version: 2,
    exportedAt: new Date().toISOString(),
    trucks: [...BUILT_IN_TRUCKS, ...customTrucks],
    routes,
  };
};
