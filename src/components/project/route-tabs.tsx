import { useState } from 'react';
import { Plus, X } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useWorkspaceStore } from '@/stores/workspace-store';
import { createBlankRoute } from '@/hooks/use-active-route-sync';

/**
 * Open project routes as a Chrome-like tab strip across the top of the app
 * (h-10: the map and both side panels start below it). Double-click renames.
 */
export const RouteTabs = () => {
  const routes = useWorkspaceStore((state) => state.routes);
  const openRouteIds = useWorkspaceStore((state) => state.openRouteIds);
  const activeRouteId = useWorkspaceStore((state) => state.activeRouteId);
  const openRoute = useWorkspaceStore((state) => state.openRoute);
  const closeRoute = useWorkspaceStore((state) => state.closeRoute);
  const updateRoute = useWorkspaceStore((state) => state.updateRoute);
  const [renamedRouteId, setRenamedRouteId] = useState<string | null>(null);

  const openRoutes = openRouteIds.flatMap((routeId) =>
    routes.filter((route) => route.id === routeId)
  );

  const finishRename = (routeId: string, newName: string) => {
    if (newName.trim()) updateRoute(routeId, { name: newName.trim() });
    setRenamedRouteId(null);
  };

  return (
    <div
      role="tablist"
      aria-label="Open routes"
      className="fixed inset-x-0 top-0 z-50 flex h-10 items-end gap-px overflow-x-auto bg-muted px-2 pt-1.5 border-b"
      data-testid="route-tabs"
    >
      {openRoutes.map((route) => {
        const isActive = route.id === activeRouteId;
        return (
          <div
            key={route.id}
            role="tab"
            aria-selected={isActive}
            title={`${route.name} (double-click to rename)`}
            onClick={() => openRoute(route.id)}
            onDoubleClick={() => setRenamedRouteId(route.id)}
            className={cn(
              'group flex h-full w-56 min-w-28 shrink cursor-pointer items-center gap-2 rounded-t-lg px-3 text-sm',
              isActive
                ? 'bg-background font-medium shadow-[0_-1px_3px_rgb(0_0_0/0.08)] -mb-px'
                : 'text-muted-foreground hover:bg-background/60'
            )}
          >
            {renamedRouteId === route.id ? (
              <input
                autoFocus
                defaultValue={route.name}
                aria-label="Route name"
                className="w-full min-w-0 bg-transparent outline-none"
                onClick={(event) => event.stopPropagation()}
                onBlur={(event) => finishRename(route.id, event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    finishRename(route.id, event.currentTarget.value);
                  }
                  if (event.key === 'Escape') setRenamedRouteId(null);
                }}
              />
            ) : (
              <span className="min-w-0 flex-1 truncate">{route.name}</span>
            )}
            <button
              type="button"
              aria-label={`Close ${route.name}`}
              className="rounded-sm p-0.5 opacity-60 hover:bg-muted-foreground/20 hover:opacity-100"
              onClick={(event) => {
                event.stopPropagation();
                closeRoute(route.id);
              }}
            >
              <X className="size-3" />
            </button>
          </div>
        );
      })}
      <Button
        variant="ghost"
        size="icon-xs"
        className="mb-1 ml-1 shrink-0 self-center"
        onClick={createBlankRoute}
        aria-label="New route"
        title="New route"
        data-testid="new-route-tab-button"
      >
        <Plus />
      </Button>
    </div>
  );
};
