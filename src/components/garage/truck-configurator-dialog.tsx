import { useEffect, useState } from 'react';
import { Copy, Save, Trash2 } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { profileSettings } from '@/components/settings-panel/settings-options';
import { useCommonStore } from '@/stores/common-store';
import {
  createWorkspaceId,
  useActiveRoute,
  useWorkspaceStore,
} from '@/stores/workspace-store';
import {
  BUILT_IN_TRUCKS,
  TRUCK_NUMERIC_PARAMS,
  isBuiltInTruck,
  truckSpecsFromSettings,
  type TruckNumericParam,
  type TruckSpecs,
} from '@/utils/truck-presets';
import { useApplyTruck } from './use-apply-truck';

const NEW_TRUCK = 'new';

const truckParamDefinitions = TRUCK_NUMERIC_PARAMS.flatMap((param) =>
  profileSettings.truck.numeric.filter((setting) => setting.param === param)
);

const clampToRange = (param: TruckNumericParam, value: number) => {
  const definition = truckParamDefinitions.find(
    (setting) => setting.param === param
  );
  if (!definition || Number.isNaN(value)) return definition?.settings.min ?? 0;
  return Math.min(
    definition.settings.max,
    Math.max(definition.settings.min, value)
  );
};

interface TruckConfiguratorDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Truck to start from; defaults to the active route's truck */
  initialTruckId?: string | null;
  /** Also put the saved truck on the active route */
  applyOnSave?: boolean;
}

export const TruckConfiguratorDialog = ({
  open,
  onOpenChange,
  initialTruckId,
  applyOnSave = true,
}: TruckConfiguratorDialogProps) => {
  const settings = useCommonStore((state) => state.settings);
  const customTrucks = useWorkspaceStore((state) => state.customTrucks);
  const activeRoute = useActiveRoute();
  const saveTruck = useWorkspaceStore((state) => state.saveTruck);
  const deleteTruck = useWorkspaceStore((state) => state.deleteTruck);
  const applyTruck = useApplyTruck();

  const allTrucks = [...BUILT_IN_TRUCKS, ...customTrucks];
  const [editedTruckId, setEditedTruckId] = useState(NEW_TRUCK);
  const [draftName, setDraftName] = useState('');
  const [draftSpecs, setDraftSpecs] = useState<TruckSpecs>(() =>
    truckSpecsFromSettings(settings)
  );

  const loadDraft = (truckId: string) => {
    const truck = allTrucks.find((candidate) => candidate.id === truckId);
    setEditedTruckId(truck ? truck.id : NEW_TRUCK);
    setDraftName(
      truck
        ? isBuiltInTruck(truck.id)
          ? `${truck.name} (copy)`
          : truck.name
        : ''
    );
    setDraftSpecs(
      truck ? { ...truck.specs } : truckSpecsFromSettings(settings)
    );
  };

  // Start from the truck in use each time the dialog opens
  useEffect(() => {
    if (open) loadDraft(initialTruckId ?? activeRoute?.truckId ?? NEW_TRUCK);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const editsBuiltIn = isBuiltInTruck(editedTruckId);
  const trimmedName = draftName.trim();

  const handleSave = () => {
    const savedTruck = {
      // Built-in trucks are read-only, so editing one saves a copy
      id:
        editedTruckId === NEW_TRUCK || editsBuiltIn
          ? createWorkspaceId('truck')
          : editedTruckId,
      name: trimmedName,
      specs: draftSpecs,
    };
    saveTruck(savedTruck);
    if (applyOnSave) void applyTruck(savedTruck);
    onOpenChange(false);
  };

  const handleDelete = () => {
    deleteTruck(editedTruckId);
    loadDraft(NEW_TRUCK);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Truck configurator</DialogTitle>
          <DialogDescription>
            Trucks are part of the project: they stay in this browser and are
            included in the project export.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <Label htmlFor="edited-truck">Start from</Label>
            <Select value={editedTruckId} onValueChange={loadDraft}>
              <SelectTrigger id="edited-truck" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NEW_TRUCK}>
                  New truck from current settings
                </SelectItem>
                <SelectSeparator />
                {allTrucks.map((truck) => (
                  <SelectItem key={truck.id} value={truck.id}>
                    {truck.name}
                    {isBuiltInTruck(truck.id) && ' (standard)'}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex flex-col gap-1">
            <Label htmlFor="truck-name">Name</Label>
            <Input
              id="truck-name"
              value={draftName}
              placeholder="e.g. Volvo FH 40 t"
              onChange={(event) => setDraftName(event.target.value)}
            />
          </div>

          <div className="grid grid-cols-2 gap-x-3 gap-y-2">
            {truckParamDefinitions.map((definition) => {
              const param = definition.param as TruckNumericParam;
              return (
                <div key={param} className="flex flex-col gap-1">
                  <Label htmlFor={`truck-${param}`} className="text-xs">
                    {definition.name}
                    <span className="text-muted-foreground font-normal">
                      {definition.unit}
                    </span>
                  </Label>
                  <Input
                    id={`truck-${param}`}
                    type="number"
                    min={definition.settings.min}
                    max={definition.settings.max}
                    step="any"
                    value={draftSpecs[param]}
                    onChange={(event) =>
                      setDraftSpecs((specs) => ({
                        ...specs,
                        [param]: event.target.valueAsNumber,
                      }))
                    }
                    onBlur={() =>
                      setDraftSpecs((specs) => ({
                        ...specs,
                        [param]: clampToRange(param, specs[param]),
                      }))
                    }
                  />
                </div>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <Checkbox
              id="truck-hazmat"
              checked={draftSpecs.hazmat}
              onCheckedChange={(checked) =>
                setDraftSpecs((specs) => ({
                  ...specs,
                  hazmat: checked === true,
                }))
              }
            />
            <Label htmlFor="truck-hazmat">Hazardous materials (ADR)</Label>
          </div>
        </div>

        <DialogFooter className="gap-2 sm:justify-between">
          <div className="flex gap-2">
            <Button
              variant="outline"
              onClick={() => setDraftSpecs(truckSpecsFromSettings(settings))}
              title="Take the values from the current settings panel"
            >
              <Copy />
              Current settings
            </Button>
            {editedTruckId !== NEW_TRUCK && !editsBuiltIn && (
              <Button variant="destructive-outline" onClick={handleDelete}>
                <Trash2 />
                Delete
              </Button>
            )}
          </div>
          <Button
            onClick={handleSave}
            disabled={trimmedName === ''}
            data-testid="save-truck-button"
          >
            <Save />
            {editsBuiltIn ? 'Save as copy' : 'Save'}
            {applyOnSave && ' & use'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
