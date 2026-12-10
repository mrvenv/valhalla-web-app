import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useParams } from '@tanstack/react-router';
import { Switch } from '@/components/ui/switch';
import { useCommonStore } from '@/stores/common-store';
import { useDirectionsQuery } from '@/hooks/use-directions-queries';
import {
  getBaseUrl,
  setBaseUrl,
  getDefaultBaseUrl,
  getOriginalBaseUrl,
  validateBaseUrl,
  normalizeBaseUrl,
  testConnection,
} from '@/utils/base-url';
import { CollapsibleSection } from '@/components/ui/collapsible-section';
import { Server, RotateCcw, Loader2, History } from 'lucide-react';
import {
  Field,
  FieldLabel,
  FieldDescription,
  FieldError,
} from '@/components/ui/field';

export const ServerSettings = () => {
  const [baseUrl, setBaseUrlState] = useState<string>(() => getBaseUrl());
  const [isOpen, setIsOpen] = useState(false);
  const compareMode = useCommonStore((state) => state.compareMode);
  const setCompareMode = useCommonStore((state) => state.setCompareMode);
  const { activeTab } = useParams({ from: '/$activeTab' });
  const { refetch: refetchDirections } = useDirectionsQuery();

  const refreshDirections = () => {
    if (activeTab === 'directions') refetchDirections();
  };

  const connectionMutation = useMutation({
    mutationFn: testConnection,
    onSuccess: (result, url) => {
      if (result.reachable) {
        const normalizedUrl = normalizeBaseUrl(url);
        setBaseUrl(normalizedUrl);
        setBaseUrlState(normalizedUrl);
      }
    },
  });

  const getErrorMessage = (): string | null => {
    if (connectionMutation.error) {
      return connectionMutation.error.message || 'Connection failed';
    }
    if (connectionMutation.data && !connectionMutation.data.reachable) {
      return connectionMutation.data.error || 'Server unreachable';
    }
    return null;
  };

  const errorMessage = getErrorMessage();

  const handleBaseUrlChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setBaseUrlState(e.target.value);
    connectionMutation.reset();
  };

  const handleBaseUrlBlur = () => {
    const currentStoredUrl = getBaseUrl();
    const trimmedUrl = baseUrl.trim();

    if (trimmedUrl === currentStoredUrl) {
      return;
    }

    const lastTestedUrl = connectionMutation.variables;
    if (lastTestedUrl === trimmedUrl && errorMessage) {
      return;
    }

    if (trimmedUrl === '' || trimmedUrl === getDefaultBaseUrl()) {
      setBaseUrl(trimmedUrl);
      setBaseUrlState(trimmedUrl || getDefaultBaseUrl());
      connectionMutation.reset();
      return;
    }

    const validation = validateBaseUrl(trimmedUrl);
    if (!validation.valid) {
      connectionMutation.mutate(trimmedUrl);
      return;
    }

    connectionMutation.mutate(trimmedUrl);
  };

  const selectServer = (url: string) => {
    setBaseUrlState(url);
    setBaseUrl(url);
    connectionMutation.reset();
    refreshDirections();
  };

  const handleCompareModeChange = (enabled: boolean) => {
    setCompareMode(enabled);
    refreshDirections();
  };

  const isOriginalSelected =
    normalizeBaseUrl(baseUrl) === normalizeBaseUrl(getOriginalBaseUrl());

  return (
    <CollapsibleSection
      title="Server Settings"
      icon={Server}
      open={isOpen}
      onOpenChange={setIsOpen}
    >
      <div className="space-y-2">
        <Field data-invalid={!!errorMessage}>
          <FieldLabel htmlFor="base-url-input">Base URL</FieldLabel>
          <FieldDescription>
            The Valhalla server URL for routing and isochrone requests
          </FieldDescription>
          <div className="flex gap-2">
            <div className="flex-1 relative">
              <Input
                id="base-url-input"
                type="url"
                placeholder="https://valhalla.example.com"
                value={baseUrl}
                onChange={handleBaseUrlChange}
                onBlur={handleBaseUrlBlur}
                disabled={connectionMutation.isPending}
                aria-invalid={!!errorMessage}
                className={
                  errorMessage
                    ? 'border-destructive focus-visible:ring-destructive/50'
                    : ''
                }
              />
              {connectionMutation.isPending && (
                <div className="absolute right-3 top-1/2 -translate-y-1/2">
                  <Loader2 className="size-4 animate-spin text-muted-foreground" />
                </div>
              )}
            </div>
          </div>
          <FieldError>{errorMessage}</FieldError>
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => selectServer(getDefaultBaseUrl())}
            disabled={
              connectionMutation.isPending ||
              normalizeBaseUrl(baseUrl) === getDefaultBaseUrl()
            }
          >
            <RotateCcw className="size-3.5" />
            New Valhalla
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => selectServer(getOriginalBaseUrl())}
            disabled={connectionMutation.isPending || isOriginalSelected}
          >
            <History className="size-3.5" />
            Original Valhalla
          </Button>
        </div>
        <Field>
          <div className="flex items-center justify-between gap-3">
            <FieldLabel htmlFor="compare-mode-toggle">
              Comparison mode
            </FieldLabel>
            <Switch
              id="compare-mode-toggle"
              checked={compareMode}
              onCheckedChange={handleCompareModeChange}
            />
          </div>
          <FieldDescription>
            Also route with the original Valhalla ({getOriginalBaseUrl()}) and
            show both routes side by side
          </FieldDescription>
        </Field>
      </div>
    </CollapsibleSection>
  );
};
