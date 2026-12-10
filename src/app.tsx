import { MapProvider } from 'react-map-gl/maplibre';
import { MapComponent } from './components/map';
import { RoutePlanner } from './components/route-planner';
import { SettingsPanel } from './components/settings-panel/settings-panel';
import { Toaster } from '@/components/ui/sonner';
import { RouteTabs } from '@/components/project/route-tabs';

export const App = () => {
  return (
    <MapProvider>
      {/* Chrome-like tab strip; everything else sits below its h-10 */}
      <RouteTabs />
      <div className="fixed inset-x-0 top-10 bottom-0">
        <MapComponent />
      </div>
      <RoutePlanner />
      <SettingsPanel />
      <Toaster position="bottom-center" duration={5000} richColors />
    </MapProvider>
  );
};
