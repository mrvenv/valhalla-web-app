import { useRef, useState, type ChangeEvent } from 'react';
import { useNavigate, useSearch } from '@tanstack/react-router';
import {
  Bookmark,
  Download,
  FolderOpen,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import { toast } from 'sonner';
import { format } from 'date-fns';

import { Button } from '@/components/ui/button';
import { CollapsibleSection } from '@/components/ui/collapsible-section';
import { Input } from '@/components/ui/input';
import { useCommonStore } from '@/stores/common-store';
import { useDirectionsStore } from '@/stores/directions-store';
import {
  buildWorkspaceFile,
  createWorkspaceId,
  parseWorkspaceFile,
  useWorkspaceStore,
  type SavedRoute,
} from '@/stores/workspace-store';
import { useDirectionsQuery } from '@/hooks/use-directions-queries';
import { BUILT_IN_TRUCKS } from '@/utils/truck-presets';

const downloadJson = (fileName: string, fileContent: unknown) => {
  const blob = new Blob([JSON.stringify(fileContent, null, 2)], {
    type: 'application/json',
  });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href));
};

export const SavedRoutes = () => {
  const { profile } = useSearch({ from: '/$activeTab' });
  const navigate = useNavigate({ from: '/$activeTab' });
  const waypoints = useDirectionsStore((state) => state.waypoints);
  const setWaypoint = useDirectionsStore((state) => state.setWaypoint);
  const loadSettings = useCommonStore((state) => state.loadSettings);
  const savedRoutes = useWorkspaceStore((state) => state.savedRoutes);
  const customTrucks = useWorkspaceStore((state) => state.customTrucks);
  const activeTruckId = useWorkspaceStore((state) => state.activeTruckId);
  const saveRoute = useWorkspaceStore((state) => state.saveRoute);
  const deleteRoute = useWorkspaceStore((state) => state.deleteRoute);
  const setActiveTruckId = useWorkspaceStore((state) => state.setActiveTruckId);
  const importWorkspace = useWorkspaceStore((state) => state.importWorkspace);
  const { refetch: refetchDirections } = useDirectionsQuery();

  const [open, setOpen] = useState(true);
  const [routeName, setRouteName] = useState('');
  const importInputRef = useRef<HTMLInputElement>(null);

  const selectedWaypoints = waypoints.flatMap((waypoint) =>
    waypoint.geocodeResults.filter((geocodeResult) => geocodeResult.selected)
  );
  const canSave = selectedWaypoints.length >= 2;
  const defaultRouteName = canSave
    ? `${selectedWaypoints[0]?.title} → ${selectedWaypoints.at(-1)?.title}`
    : '';

  const truckName = (truckId: string | null) =>
    [...BUILT_IN_TRUCKS, ...customTrucks].find((truck) => truck.id === truckId)
      ?.name;

  const handleSaveRoute = () => {
    const currentProfile = profile ?? 'bicycle';
    saveRoute({
      id: createWorkspaceId('route'),
      name: routeName.trim() || defaultRouteName,
      savedAt: new Date().toISOString(),
      profile: currentProfile,
      truckId: currentProfile === 'truck' ? activeTruckId : null,
      waypoints: selectedWaypoints,
      settings: useCommonStore.getState().settings,
    });
    setRouteName('');
  };

  const handleLoadRoute = async (savedRoute: SavedRoute) => {
    loadSettings(savedRoute.settings);
    if (savedRoute.truckId) setActiveTruckId(savedRoute.truckId);
    setWaypoint(
      savedRoute.waypoints.map((savedWaypoint, index) => ({
        id: String(index),
        userInput: savedWaypoint.title,
        geocodeResults: [{ ...savedWaypoint, selected: true }],
      }))
    );
    // The query reads the profile from the router, so wait for it
    await navigate({
      search: (prev) => ({ ...prev, profile: savedRoute.profile }),
      hash: true,
      replace: true,
    });
    refetchDirections();
  };

  const handleExport = () => {
    downloadJson(
      `valhalla-project-${format(new Date(), 'yyyy-MM-dd')}.json`,
      buildWorkspaceFile()
    );
  };

  const handleImport = async (event: ChangeEvent<HTMLInputElement>) => {
    const projectFile = event.target.files?.[0];
    event.target.value = '';
    if (!projectFile) return;
    try {
      const workspaceFile = parseWorkspaceFile(
        JSON.parse(await projectFile.text())
      );
      importWorkspace(workspaceFile);
      toast.success('Project imported', {
        description: `${workspaceFile.customTrucks.length} trucks, ${workspaceFile.savedRoutes.length} routes`,
        position: 'bottom-center',
      });
    } catch {
      toast.error('Not a project file', {
        description: `${projectFile.name} could not be read`,
        position: 'bottom-center',
      });
    }
  };

  return (
    <CollapsibleSection
      title="Saved routes"
      icon={Bookmark}
      open={open}
      onOpenChange={setOpen}
      className="bg-muted/60 rounded-md px-3 py-2"
    >
      <div className="flex flex-col gap-2 py-1">
        <div className="flex gap-2">
          <Input
            value={routeName}
            placeholder={canSave ? defaultRouteName : 'Set waypoints first'}
            onChange={(event) => setRouteName(event.target.value)}
            disabled={!canSave}
            aria-label="Route name"
          />
          <Button
            variant="outline"
            onClick={handleSaveRoute}
            disabled={!canSave}
            data-testid="save-route-button"
          >
            <Save />
            Save
          </Button>
        </div>

        {savedRoutes.length > 0 && (
          <ul className="flex flex-col gap-1" data-testid="saved-routes-list">
            {savedRoutes.map((savedRoute) => (
              <li
                key={savedRoute.id}
                className="flex items-center gap-2 rounded-md bg-background px-2 py-1"
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">
                    {savedRoute.name}
                  </div>
                  <div className="truncate text-xs text-muted-foreground">
                    {[
                      savedRoute.profile,
                      truckName(savedRoute.truckId),
                      `${savedRoute.waypoints.length} points`,
                      format(new Date(savedRoute.savedAt), 'dd.MM.yyyy HH:mm'),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </div>
                </div>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  onClick={() => handleLoadRoute(savedRoute)}
                  aria-label={`Load ${savedRoute.name}`}
                  title="Load route with its settings"
                >
                  <FolderOpen />
                </Button>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  onClick={() => deleteRoute(savedRoute.id)}
                  aria-label={`Delete ${savedRoute.name}`}
                  title="Delete"
                >
                  <Trash2 />
                </Button>
              </li>
            ))}
          </ul>
        )}

        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            className="flex-1"
            onClick={handleExport}
            title="Download trucks and saved routes as a file"
          >
            <Download />
            Export project
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="flex-1"
            onClick={() => importInputRef.current?.click()}
            title="Add trucks and routes from a project file"
          >
            <Upload />
            Import project
          </Button>
          <input
            ref={importInputRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={handleImport}
            data-testid="import-project-input"
          />
        </div>
      </div>
    </CollapsibleSection>
  );
};
