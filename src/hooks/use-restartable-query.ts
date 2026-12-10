import { useCallback } from 'react';
import {
  useQuery,
  useQueryClient,
  type QueryFunction,
  type QueryKey,
} from '@tanstack/react-query';

/**
 * A manual query (refetched by the UI after every input change) whose
 * refetch() always restarts it with the latest inputs.
 *
 * TanStack Query's own refetch() only cancels a running fetch once the query
 * has data; before that it returns the running promise, so an input changed
 * during the first request was silently ignored. Cancelling explicitly aborts
 * the running fetch (the queryFn must pass its signal on and skip side effects
 * once aborted), so a slower stale response can't overwrite a newer one.
 *
 * Results reach the UI through the stores (written by the queryFn), so only
 * refetch is exposed. `queryKey` must be a stable (module-level) constant.
 */
export function useRestartableQuery<TData>(
  queryKey: QueryKey,
  queryFn: QueryFunction<TData>
) {
  const queryClient = useQueryClient();
  const { refetch } = useQuery({
    queryKey,
    queryFn,
    enabled: false,
    retry: false,
  });

  const restart = useCallback(async () => {
    await queryClient.cancelQueries({ queryKey });
    return refetch();
  }, [queryClient, queryKey, refetch]);

  return { refetch: restart };
}
