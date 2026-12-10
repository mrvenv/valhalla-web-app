import { create } from 'zustand';
import { devtools, persist } from 'zustand/middleware';
import { immer } from 'zustand/middleware/immer';
import { z } from 'zod';

import type { ActiveWaypoint, PossibleSettings } from '@/components/types';
import { profileEnum, type Profile } from '@/stores/common-store';
import { TRUCK_NUMERIC_PARAMS, type TruckPreset } from '@/utils/truck-presets';

export interface SavedRoute {
  id: string;
  name: string;
  savedAt: string;
  profile: Profile;
  truckId: string | null;
  /** Only the selected geocode result of each waypoint */
  waypoints: ActiveWaypoint[];
  settings: PossibleSettings;
}

interface WorkspaceState {
  /** User-made trucks; the built-in ones live in code */
  customTrucks: TruckPreset[];
  activeTruckId: string | null;
  savedRoutes: SavedRoute[];
}

interface WorkspaceActions {
  saveTruck: (truck: TruckPreset) => void;
  deleteTruck: (truckId: string) => void;
  setActiveTruckId: (truckId: string | null) => void;
  saveRoute: (route: SavedRoute) => void;
  deleteRoute: (routeId: string) => void;
  importWorkspace: (workspaceFile: WorkspaceFile) => void;
}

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

const savedRouteSchema = z.object({
  id: z.string(),
  name: z.string(),
  savedAt: z.string(),
  profile: profileEnum,
  truckId: z.string().nullable(),
  waypoints: z
    .array(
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
    )
    .min(2),
  settings: z.record(z.string(), z.unknown()),
});

export const WORKSPACE_FILE_KIND = 'valhalla-web-workspace';

const workspaceFileSchema = z.object({
  kind: z.literal(WORKSPACE_FILE_KIND),
  version: z.literal(1),
  exportedAt: z.string(),
  customTrucks: z.array(truckPresetSchema),
  activeTruckId: z.string().nullable(),
  savedRoutes: z.array(savedRouteSchema),
});

export interface WorkspaceFile {
  kind: typeof WORKSPACE_FILE_KIND;
  version: 1;
  exportedAt: string;
  customTrucks: TruckPreset[];
  activeTruckId: string | null;
  savedRoutes: SavedRoute[];
}

/** Throws a ZodError when the file is not a workspace export. */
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

export const useWorkspaceStore = create<WorkspaceState & WorkspaceActions>()(
  devtools(
    persist(
      immer((set) => ({
        customTrucks: [],
        activeTruckId: null,
        savedRoutes: [],

        saveTruck: (truck) =>
          set((state) => {
            state.customTrucks = mergeById(state.customTrucks, [truck]);
          }),
        deleteTruck: (truckId) =>
          set((state) => {
            state.customTrucks = state.customTrucks.filter(
              (truck) => truck.id !== truckId
            );
            if (state.activeTruckId === truckId) state.activeTruckId = null;
          }),
        setActiveTruckId: (truckId) => set({ activeTruckId: truckId }),
        saveRoute: (route) =>
          set((state) => {
            state.savedRoutes = mergeById(state.savedRoutes, [route]);
          }),
        deleteRoute: (routeId) =>
          set((state) => {
            state.savedRoutes = state.savedRoutes.filter(
              (route) => route.id !== routeId
            );
          }),
        importWorkspace: (workspaceFile) =>
          set((state) => {
            state.customTrucks = mergeById(
              state.customTrucks,
              workspaceFile.customTrucks
            );
            state.savedRoutes = mergeById(
              state.savedRoutes,
              workspaceFile.savedRoutes
            );
            state.activeTruckId =
              workspaceFile.activeTruckId ?? state.activeTruckId;
          }),
      })),
      { name: 'valhalla_workspace', version: 1 }
    ),
    { name: 'workspace' }
  )
);

export const buildWorkspaceFile = (): WorkspaceFile => {
  const { customTrucks, activeTruckId, savedRoutes } =
    useWorkspaceStore.getState();
  return {
    kind: WORKSPACE_FILE_KIND,
    version: 1,
    exportedAt: new Date().toISOString(),
    customTrucks,
    activeTruckId,
    savedRoutes,
  };
};

/** crypto.randomUUID() needs a secure context, which a LAN deployment lacks. */
export const createWorkspaceId = (prefix: string) =>
  `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
