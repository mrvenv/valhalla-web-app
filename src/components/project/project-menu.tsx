import { useRef, useState, type ChangeEvent } from 'react';
import {
  Download,
  FolderKanban,
  Pencil,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import { toast } from 'sonner';
import { format } from 'date-fns';

import { Button } from '@/components/ui/button';
import { CollapsibleSection } from '@/components/ui/collapsible-section';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';
import {
  buildWorkspaceFile,
  parseWorkspaceFile,
  useActiveRoute,
  useWorkspaceStore,
} from '@/stores/workspace-store';
import { createBlankRoute } from '@/hooks/use-active-route-sync';
import { TruckConfiguratorDialog } from '@/components/garage/truck-configurator-dialog';
import { useApplyTruck } from '@/components/garage/use-apply-truck';
import {
  BUILT_IN_TRUCKS,
  describeTruck,
  isBuiltInTruck,
} from '@/utils/truck-presets';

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

const listItemClassName =
  'flex items-center gap-2 rounded-md bg-background px-2 py-1';

const ProjectRoutesList = () => {
  const routes = useWorkspaceStore((state) => state.routes);
  const customTrucks = useWorkspaceStore((state) => state.customTrucks);
  const activeRouteId = useWorkspaceStore((state) => state.activeRouteId);
  const openRouteIds = useWorkspaceStore((state) => state.openRouteIds);
  const openRoute = useWorkspaceStore((state) => state.openRoute);
  const deleteRoute = useWorkspaceStore((state) => state.deleteRoute);

  const truckName = (truckId: string | null) =>
    [...BUILT_IN_TRUCKS, ...customTrucks].find((truck) => truck.id === truckId)
      ?.name;

  return (
    <div className="flex flex-col gap-1">
      <ul className="flex flex-col gap-1" data-testid="project-routes">
        {routes.map((route) => (
          <li
            key={route.id}
            className={cn(
              listItemClassName,
              'cursor-pointer hover:bg-accent',
              route.id === activeRouteId && 'ring-primary ring-1'
            )}
            onClick={() => openRoute(route.id)}
            title="Open in a tab"
          >
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-medium">
                {route.name}
                {openRouteIds.includes(route.id) && (
                  <span className="text-muted-foreground font-normal">
                    {' '}
                    · open
                  </span>
                )}
              </div>
              <div className="truncate text-xs text-muted-foreground">
                {[
                  route.profile,
                  truckName(route.truckId),
                  `${route.waypoints.length} points`,
                  format(new Date(route.updatedAt), 'dd.MM.yyyy HH:mm'),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </div>
            </div>
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={(event) => {
                event.stopPropagation();
                deleteRoute(route.id);
              }}
              aria-label={`Delete ${route.name}`}
              title="Delete route"
            >
              <Trash2 />
            </Button>
          </li>
        ))}
      </ul>
      <Button variant="outline" size="sm" onClick={createBlankRoute}>
        <Plus />
        New route
      </Button>
    </div>
  );
};

const ProjectVehiclesList = () => {
  const customTrucks = useWorkspaceStore((state) => state.customTrucks);
  const deleteTruck = useWorkspaceStore((state) => state.deleteTruck);
  const activeTruckId = useActiveRoute()?.truckId;
  const applyTruck = useApplyTruck();
  const [configuratorOpen, setConfiguratorOpen] = useState(false);
  const [configuredTruckId, setConfiguredTruckId] = useState('new');

  const openConfigurator = (truckId: string) => {
    setConfiguredTruckId(truckId);
    setConfiguratorOpen(true);
  };

  return (
    <div className="flex flex-col gap-1">
      <ul className="flex flex-col gap-1" data-testid="project-vehicles">
        {[...BUILT_IN_TRUCKS, ...customTrucks].map((truck) => (
          <li
            key={truck.id}
            className={cn(
              listItemClassName,
              'cursor-pointer hover:bg-accent',
              truck.id === activeTruckId && 'ring-primary ring-1'
            )}
            onClick={() => void applyTruck(truck)}
            title="Use on the active route"
          >
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-medium">
                {truck.name}
                {isBuiltInTruck(truck.id) && (
                  <span className="text-muted-foreground font-normal">
                    {' '}
                    · standard
                  </span>
                )}
              </div>
              <div className="truncate text-xs text-muted-foreground">
                {describeTruck(truck)}
              </div>
            </div>
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={(event) => {
                event.stopPropagation();
                openConfigurator(truck.id);
              }}
              aria-label={`Edit ${truck.name}`}
              title={isBuiltInTruck(truck.id) ? 'Edit a copy' : 'Edit'}
            >
              <Pencil />
            </Button>
            {!isBuiltInTruck(truck.id) && (
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={(event) => {
                  event.stopPropagation();
                  deleteTruck(truck.id);
                }}
                aria-label={`Delete ${truck.name}`}
                title="Delete truck"
              >
                <Trash2 />
              </Button>
            )}
          </li>
        ))}
      </ul>
      <Button
        variant="outline"
        size="sm"
        onClick={() => openConfigurator('new')}
      >
        <Plus />
        New vehicle
      </Button>
      <TruckConfiguratorDialog
        open={configuratorOpen}
        onOpenChange={setConfiguratorOpen}
        initialTruckId={configuredTruckId}
        applyOnSave={false}
      />
    </div>
  );
};

/** The project: all its routes and vehicles, and its export/import. */
export const ProjectMenu = () => {
  const importWorkspace = useWorkspaceStore((state) => state.importWorkspace);
  const [open, setOpen] = useState(true);
  const importInputRef = useRef<HTMLInputElement>(null);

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
        description: `${workspaceFile.trucks.length} vehicles, ${workspaceFile.routes.length} routes`,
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
      title="Project"
      icon={FolderKanban}
      open={open}
      onOpenChange={setOpen}
      className="bg-muted/60 rounded-md px-3 py-2"
    >
      <div className="flex flex-col gap-2 py-1">
        <Tabs defaultValue="routes">
          <TabsList className="w-full">
            <TabsTrigger value="routes">Routes</TabsTrigger>
            <TabsTrigger value="vehicles">Vehicles</TabsTrigger>
          </TabsList>
          <TabsContent value="routes">
            <ProjectRoutesList />
          </TabsContent>
          <TabsContent value="vehicles">
            <ProjectVehiclesList />
          </TabsContent>
        </Tabs>

        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            className="flex-1"
            onClick={handleExport}
            title="Download all vehicles and routes as a file"
          >
            <Download />
            Export project
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="flex-1"
            onClick={() => importInputRef.current?.click()}
            title="Add vehicles and routes from a project file"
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
