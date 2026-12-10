import { useEffect, useState } from 'react';
import { Truck, Wrench } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useCommonStore } from '@/stores/common-store';
import { useWorkspaceStore } from '@/stores/workspace-store';
import { BUILT_IN_TRUCKS, settingsMatchTruck } from '@/utils/truck-presets';
import { TruckConfiguratorDialog } from './truck-configurator-dialog';
import { useApplyTruck } from './use-apply-truck';

/**
 * Settings are not persisted, the chosen truck is: re-apply it once per page
 * load. Not on every mount, since this unmounts with the sidebar and would
 * then undo changes made in the settings panel.
 */
let restoredTruckOnLoad = false;

export const TruckPicker = () => {
  const settings = useCommonStore((state) => state.settings);
  const customTrucks = useWorkspaceStore((state) => state.customTrucks);
  const activeTruckId = useWorkspaceStore((state) => state.activeTruckId);
  const applyTruck = useApplyTruck();
  const [configuratorOpen, setConfiguratorOpen] = useState(false);

  const allTrucks = [...BUILT_IN_TRUCKS, ...customTrucks];
  const activeTruck = allTrucks.find((truck) => truck.id === activeTruckId);
  const isModified =
    activeTruck !== undefined &&
    !settingsMatchTruck(settings, activeTruck.specs);

  useEffect(() => {
    if (restoredTruckOnLoad) return;
    restoredTruckOnLoad = true;
    if (activeTruck && isModified) applyTruck(activeTruck);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleTruckChange = (truckId: string) => {
    const selectedTruck = allTrucks.find((truck) => truck.id === truckId);
    if (selectedTruck) applyTruck(selectedTruck);
  };

  return (
    <div className="flex flex-col gap-1">
      <Label htmlFor="truck-picker" className="text-sm font-medium">
        <Truck className="size-4" />
        Truck
        {isModified && (
          <span className="text-muted-foreground font-normal">
            (modified in settings)
          </span>
        )}
      </Label>
      <div className="flex gap-2">
        <Select value={activeTruck?.id ?? ''} onValueChange={handleTruckChange}>
          <SelectTrigger
            id="truck-picker"
            className="w-full"
            data-testid="truck-picker"
          >
            <SelectValue placeholder="Choose a configured truck" />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              <SelectLabel>Standard</SelectLabel>
              {BUILT_IN_TRUCKS.map((truck) => (
                <SelectItem key={truck.id} value={truck.id}>
                  {truck.name}
                </SelectItem>
              ))}
            </SelectGroup>
            {customTrucks.length > 0 && (
              <SelectGroup>
                <SelectLabel>My trucks</SelectLabel>
                {customTrucks.map((truck) => (
                  <SelectItem key={truck.id} value={truck.id}>
                    {truck.name}
                  </SelectItem>
                ))}
              </SelectGroup>
            )}
          </SelectContent>
        </Select>
        <Button
          variant="outline"
          size="icon"
          onClick={() => setConfiguratorOpen(true)}
          aria-label="Configure trucks"
          title="Configure trucks"
        >
          <Wrench />
        </Button>
      </div>
      <TruckConfiguratorDialog
        open={configuratorOpen}
        onOpenChange={setConfiguratorOpen}
      />
    </div>
  );
};
