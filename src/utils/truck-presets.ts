import type { PossibleSettings } from '@/components/types';

/** Costing options that describe the vehicle itself, and so make up a truck. */
export const TRUCK_NUMERIC_PARAMS = [
  'length',
  'width',
  'height',
  'weight',
  'axle_load',
  'axle_count',
  'top_speed',
  'fuel_weight',
  'fuel_cost_factor',
] as const;

export type TruckNumericParam = (typeof TRUCK_NUMERIC_PARAMS)[number];

export type TruckSpecs = Record<TruckNumericParam, number> & {
  hazmat: boolean;
};

export interface TruckPreset {
  id: string;
  name: string;
  specs: TruckSpecs;
}

const DEFAULT_FUEL = { fuel_weight: 0, fuel_cost_factor: 90 };

/** Typical EU vehicles; read-only, they can be copied in the configurator. */
export const BUILT_IN_TRUCKS: readonly TruckPreset[] = [
  {
    id: 'builtin-van',
    name: 'Van 3.5 t',
    specs: {
      length: 6,
      width: 2.1,
      height: 2.7,
      weight: 3.5,
      axle_load: 2,
      axle_count: 2,
      top_speed: 130,
      hazmat: false,
      ...DEFAULT_FUEL,
    },
  },
  {
    id: 'builtin-rigid-12',
    name: 'Rigid truck 12 t',
    specs: {
      length: 8.5,
      width: 2.55,
      height: 3.6,
      weight: 12,
      axle_load: 8,
      axle_count: 2,
      top_speed: 90,
      hazmat: false,
      ...DEFAULT_FUEL,
    },
  },
  {
    id: 'builtin-rigid-26',
    name: 'Rigid truck 26 t',
    specs: {
      length: 10.5,
      width: 2.55,
      height: 4,
      weight: 26,
      axle_load: 10,
      axle_count: 3,
      top_speed: 90,
      hazmat: false,
      ...DEFAULT_FUEL,
    },
  },
  {
    id: 'builtin-semi-40',
    name: 'Semi-trailer 40 t',
    specs: {
      length: 16.5,
      width: 2.55,
      height: 4,
      weight: 40,
      axle_load: 10,
      axle_count: 5,
      top_speed: 90,
      hazmat: false,
      ...DEFAULT_FUEL,
    },
  },
  {
    id: 'builtin-road-train-44',
    name: 'Road train 44 t',
    specs: {
      length: 18.75,
      width: 2.55,
      height: 4,
      weight: 44,
      axle_load: 11.5,
      axle_count: 6,
      top_speed: 90,
      hazmat: false,
      ...DEFAULT_FUEL,
    },
  },
  {
    id: 'builtin-adr-tanker',
    name: 'ADR tanker 36 t',
    specs: {
      length: 16.5,
      width: 2.55,
      height: 3.8,
      weight: 36,
      axle_load: 10,
      axle_count: 5,
      top_speed: 80,
      hazmat: true,
      ...DEFAULT_FUEL,
    },
  },
];

export const isBuiltInTruck = (truckId: string) =>
  BUILT_IN_TRUCKS.some((truck) => truck.id === truckId);

export const truckSpecsFromSettings = (
  settings: PossibleSettings
): TruckSpecs => {
  const specs = { hazmat: Boolean(settings.hazmat) } as TruckSpecs;
  for (const param of TRUCK_NUMERIC_PARAMS) {
    specs[param] = Number(settings[param]);
  }
  return specs;
};

export const settingsMatchTruck = (
  settings: PossibleSettings,
  specs: TruckSpecs
) =>
  Boolean(settings.hazmat) === specs.hazmat &&
  TRUCK_NUMERIC_PARAMS.every((param) => settings[param] === specs[param]);
