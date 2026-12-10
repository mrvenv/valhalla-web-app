import { GitCompareArrows } from 'lucide-react';

import type { Summary } from '@/components/types';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { routeObjects } from '@/components/map/constants';
import { useDirectionsStore } from '@/stores/directions-store';
import { formatDuration } from '@/utils/date-time';

interface ComparisonCardProps {
  newSummary: Summary;
  originalSummary: Summary;
}

interface ComparedMetric {
  label: string;
  newValue?: number;
  originalValue?: number;
  format: (value: number) => string;
  /** Differences smaller than this are shown as ±0 */
  threshold: number;
}

const formatKm = (km: number) => `${km.toFixed(1)} km`;
const formatLiters = (liters: number) => `${liters.toFixed(1)} l`;

const formatDelta = ({
  newValue,
  originalValue,
  format,
  threshold,
}: ComparedMetric) => {
  if (newValue === undefined || originalValue === undefined) return '—';
  const delta = newValue - originalValue;
  if (Math.abs(delta) < threshold) return '±0';
  const percent = originalValue
    ? ` (${((delta / originalValue) * 100).toFixed(1)}%)`
    : '';
  return `${delta > 0 ? '+' : '−'}${format(Math.abs(delta))}${percent}`;
};

export const ComparisonCard = ({
  newSummary,
  originalSummary,
}: ComparisonCardProps) => {
  const showOnMap = useDirectionsStore((state) => state.comparison.show);
  const toggleShowComparison = useDirectionsStore(
    (state) => state.toggleShowComparison
  );

  const metrics: ComparedMetric[] = [
    {
      label: 'Length',
      newValue: newSummary.length,
      originalValue: originalSummary.length,
      format: formatKm,
      threshold: 0.05,
    },
    {
      label: 'Duration',
      newValue: newSummary.time,
      originalValue: originalSummary.time,
      format: formatDuration,
      threshold: 1,
    },
    {
      label: 'Fuel',
      newValue: newSummary.fuel,
      originalValue: originalSummary.fuel,
      format: formatLiters,
      threshold: 0.05,
    },
  ];

  return (
    <div
      className="flex flex-col gap-2 border rounded-md p-2 border-l-4"
      style={{ borderLeftColor: routeObjects.comparisonColor }}
      data-testid="comparison-card"
    >
      <div className="flex items-center justify-between">
        <span className="font-bold flex items-center gap-2">
          <GitCompareArrows className="size-4" />
          New vs. original Valhalla
        </span>
        <div className="flex items-center gap-2">
          <Label htmlFor="show-comparison-on-map" className="text-xs">
            Show original
          </Label>
          <Switch
            id="show-comparison-on-map"
            checked={showOnMap}
            onCheckedChange={toggleShowComparison}
          />
        </div>
      </div>
      <table className="text-sm w-full">
        <thead className="text-muted-foreground text-xs">
          <tr>
            <th className="text-left font-normal" />
            <th className="text-right font-normal">New</th>
            <th className="text-right font-normal">Original</th>
            <th className="text-right font-normal">Δ</th>
          </tr>
        </thead>
        <tbody>
          {metrics.map((metric) => (
            <tr key={metric.label}>
              <td>{metric.label}</td>
              <td className="text-right">
                {metric.newValue !== undefined
                  ? metric.format(metric.newValue)
                  : '—'}
              </td>
              <td className="text-right">
                {metric.originalValue !== undefined
                  ? metric.format(metric.originalValue)
                  : '—'}
              </td>
              <td className="text-right whitespace-nowrap font-medium">
                {formatDelta(metric)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {originalSummary.fuel !== undefined && (
        <p className="text-xs text-muted-foreground">
          Original fuel: its route matched onto the new server and costed with
          the same truck options.
        </p>
      )}
    </div>
  );
};
