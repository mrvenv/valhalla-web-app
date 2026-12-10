import { useCallback } from 'react';

import { useCommonStore } from '@/stores/common-store';
import { useWorkspaceStore } from '@/stores/workspace-store';
import { useDirectionsQuery } from '@/hooks/use-directions-queries';
import { useIsochronesQuery } from '@/hooks/use-isochrones-queries';
import { TRUCK_NUMERIC_PARAMS, type TruckPreset } from '@/utils/truck-presets';

/** Writes a truck's specs into the costing settings and recalculates. */
export const useApplyTruck = () => {
  const updateSettings = useCommonStore((state) => state.updateSettings);
  const setActiveTruckId = useWorkspaceStore((state) => state.setActiveTruckId);
  const { refetch: refetchDirections } = useDirectionsQuery();
  const { refetch: refetchIsochrones } = useIsochronesQuery();

  return useCallback(
    (truck: TruckPreset) => {
      for (const param of TRUCK_NUMERIC_PARAMS) {
        updateSettings(param, truck.specs[param]);
      }
      updateSettings('hazmat', truck.specs.hazmat);
      setActiveTruckId(truck.id);
      refetchDirections();
      refetchIsochrones();
    },
    [updateSettings, setActiveTruckId, refetchDirections, refetchIsochrones]
  );
};
