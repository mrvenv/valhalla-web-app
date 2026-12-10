import { useCallback } from 'react';
import { useNavigate, useSearch } from '@tanstack/react-router';

import { useCommonStore } from '@/stores/common-store';
import { useWorkspaceStore } from '@/stores/workspace-store';
import { useDirectionsQuery } from '@/hooks/use-directions-queries';
import { useIsochronesQuery } from '@/hooks/use-isochrones-queries';
import { TRUCK_NUMERIC_PARAMS, type TruckPreset } from '@/utils/truck-presets';

/**
 * Puts a truck on the active route: writes its specs into the costing
 * settings (switching to the truck profile if needed) and recalculates.
 */
export const useApplyTruck = () => {
  const { profile } = useSearch({ from: '/$activeTab' });
  const navigate = useNavigate({ from: '/$activeTab' });
  const updateSettings = useCommonStore((state) => state.updateSettings);
  const updateRoute = useWorkspaceStore((state) => state.updateRoute);
  const { refetch: refetchDirections } = useDirectionsQuery();
  const { refetch: refetchIsochrones } = useIsochronesQuery();

  return useCallback(
    async (truck: TruckPreset) => {
      for (const param of TRUCK_NUMERIC_PARAMS) {
        updateSettings(param, truck.specs[param]);
      }
      updateSettings('hazmat', truck.specs.hazmat);
      const { activeRouteId } = useWorkspaceStore.getState();
      if (activeRouteId) updateRoute(activeRouteId, { truckId: truck.id });
      if (profile !== 'truck') {
        await navigate({
          search: (prev) => ({ ...prev, profile: 'truck' }),
          hash: true,
          replace: true,
        });
      }
      refetchDirections();
      refetchIsochrones();
    },
    [
      profile,
      navigate,
      updateSettings,
      updateRoute,
      refetchDirections,
      refetchIsochrones,
    ]
  );
};
