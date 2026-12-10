import { create } from 'zustand';
import { devtools } from 'zustand/middleware';
import { immer } from 'zustand/middleware/immer';
import type { PossibleSettings } from '@/components/types';
import {
  settingsInit,
  settingsInitTruckOverride,
  QUICK_SETTING_PARAMS,
} from '@/components/settings-panel/settings-options';
import { z } from 'zod';

export const profileEnum = z.enum([
  'auto',
  'bicycle',
  'pedestrian',
  'car',
  'truck',
  'bus',
  'motor_scooter',
  'motorcycle',
]);

export type Profile = z.infer<typeof profileEnum>;

interface CommonState {
  settingsPanelOpen: boolean;
  directionsPanelOpen: boolean;
  coordinates: number[][];
  loading: boolean;
  settings: PossibleSettings;
  dateTime: { type: number; value: string };
  mapReady: boolean;
  /** Also route against the original Valhalla server and show both results */
  compareMode: boolean;
}

interface CommonActions {
  showLoading: (loading: boolean) => void;
  zoomTo: (coordinates: number[][]) => void;
  toggleSettings: () => void;
  toggleDirections: () => void;
  updateSettings: (
    name: keyof PossibleSettings,
    value: PossibleSettings[keyof PossibleSettings]
  ) => void;
  resetSettings: (profile: Profile) => void;
  /** Replaces all settings, e.g. with those of a saved route */
  loadSettings: (settings: PossibleSettings) => void;
  updateDateTime: (key: 'type' | 'value', value: string | number) => void;
  setMapReady: (ready: boolean) => void;
  setCompareMode: (enabled: boolean) => void;
}

type CommonStore = CommonState & CommonActions;

const COMPARE_MODE_STORAGE_KEY = 'valhalla_compare_mode';

const loadCompareMode = () =>
  typeof window !== 'undefined' &&
  localStorage.getItem(COMPARE_MODE_STORAGE_KEY) === 'true';

// Open the left panel by default on non-mobile viewports (Tailwind md breakpoint).
const DEFAULT_PANEL_OPEN =
  typeof window !== 'undefined' && window.innerWidth >= 768;

export const useCommonStore = create<CommonStore>()(
  devtools(
    immer((set) => ({
      settingsPanelOpen: false,
      directionsPanelOpen: DEFAULT_PANEL_OPEN,
      coordinates: [],
      loading: false,
      settings: { ...settingsInit },
      dateTime: {
        type: -1,
        value: new Date().toISOString().slice(0, 16),
      },
      mapReady: false,
      compareMode: loadCompareMode(),

      showLoading: (loading) => set({ loading }),
      zoomTo: (coordinates) => set({ coordinates }),
      setMapReady: (ready) => set({ mapReady: ready }),
      setCompareMode: (enabled) => {
        if (enabled) localStorage.setItem(COMPARE_MODE_STORAGE_KEY, 'true');
        else localStorage.removeItem(COMPARE_MODE_STORAGE_KEY);
        set({ compareMode: enabled }, undefined, 'setCompareMode');
      },
      toggleSettings: () =>
        set(
          (state) => {
            state.settingsPanelOpen = !state.settingsPanelOpen;
          },
          undefined,
          'toggleSettings'
        ),
      toggleDirections: () =>
        set(
          (state) => {
            state.directionsPanelOpen = !state.directionsPanelOpen;
          },
          undefined,
          'toggleDirections'
        ),
      updateSettings: (name, value) =>
        set(
          (state) => {
            state.settings[name] = value;
          },
          undefined,
          'updateSettings'
        ),
      resetSettings: (profile) =>
        set(
          (state) => {
            const base =
              profile === 'truck' ? settingsInitTruckOverride : settingsInit;
            // Preserve quick-panel params — they're treated as cross-profile
            // user preferences (URL-permalinked) and shouldn't be wiped on a
            // profile change or an explicit Reset.
            const preserved: Partial<PossibleSettings> = {};
            for (const param of QUICK_SETTING_PARAMS) {
              preserved[param] = state.settings[param];
            }
            state.settings = { ...base, ...preserved };
          },
          undefined,
          'resetSettings'
        ),
      loadSettings: (settings) =>
        set(
          { settings: { ...settingsInit, ...settings } },
          undefined,
          'loadSettings'
        ),
      updateDateTime: (key, value) =>
        set(
          (state) => {
            // The Select control fires onValueChange with strings; coerce here
            // so type stays numeric (formatTriggerLabel uses === comparisons).
            if (key === 'type') state.dateTime.type = Number(value);
            else state.dateTime.value = value as string;
          },
          undefined,
          'updateDateTime'
        ),
    })),
    { name: 'common' }
  )
);
