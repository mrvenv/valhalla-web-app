import { useMemo } from 'react';
import { Source, Layer } from 'react-map-gl/maplibre';
import type { Feature, LineString } from 'geojson';
import { useDirectionsStore } from '@/stores/directions-store';
import { routeObjects } from '../constants';

/**
 * Main route returned by the original Valhalla server in comparison mode,
 * drawn dashed on top of the regular routes so deviations stay visible.
 */
export function ComparisonRouteLine() {
  const comparison = useDirectionsStore((state) => state.comparison);
  const directionsSuccessful = useDirectionsStore((state) => state.successful);

  const comparisonFeature = useMemo((): Feature<LineString> | null => {
    if (!directionsSuccessful || !comparison.data || !comparison.show) {
      return null;
    }

    return {
      type: 'Feature',
      geometry: {
        type: 'LineString',
        coordinates: comparison.data.decodedGeometry.map(([lat, lng]) => [
          lng ?? 0,
          lat ?? 0,
        ]),
      },
      properties: {},
    };
  }, [comparison, directionsSuccessful]);

  if (!comparisonFeature) return null;

  return (
    <Source id="comparison-route" type="geojson" data={comparisonFeature}>
      <Layer
        id="comparison-route-line"
        type="line"
        layout={{ 'line-cap': 'round', 'line-join': 'round' }}
        paint={{
          'line-color': routeObjects.comparisonColor,
          'line-width': 4,
          'line-dasharray': [1, 2],
        }}
      />
    </Source>
  );
}
