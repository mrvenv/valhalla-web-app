import { useState } from 'react';
import { Plus, X } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useWorkspaceStore } from '@/stores/workspace-store';
import { createBlankRoute } from '@/hooks/use-active-route-sync';

/** Open project routes as browser-like tabs; double-click renames. */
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
      className="flex items-end gap-0.5 overflow-x-auto border-b"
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
              'group flex max-w-40 min-w-24 shrink-0 cursor-pointer items-center gap-1 rounded-t-md border border-b-0 px-2 py-1 text-sm',
              isActive
                ? 'bg-background font-medium -mb-px'
                : 'bg-muted/60 text-muted-foreground hover:bg-muted'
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
        className="mb-1 ml-1 shrink-0"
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
