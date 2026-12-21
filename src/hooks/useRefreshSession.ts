import { sessionOptions } from '@joinmarket-webui/joinmarket-api-ts/@tanstack/react-query'
import { useQuery } from '@tanstack/react-query'
import { useApiClient } from '@/hooks/useApiClient'
import { withQueryDelay } from '@/lib/queryClient'
import type { Milliseconds } from '@/types/global'

export interface UseRefreshSessionProps {
  enabled: boolean
  refetchInterval: Milliseconds
  refetchDelay?: Milliseconds
}

/**
 * Temporarily refresh the session more often than the default interval.
 * The query is shared with `JamSessionInfoContextProvider` (same query key),
 * so the result is shared with every consumer of the session.
 */
export function useRefreshSession({ enabled, refetchInterval, refetchDelay = 1 }: UseRefreshSessionProps): void {
  const client = useApiClient()
  const sessionQueryOptions = sessionOptions({
    client,
  })

  useQuery({
    ...sessionQueryOptions,
    queryFn: withQueryDelay(sessionQueryOptions.queryFn, {
      delayBefore: refetchDelay,
    }),
    enabled,
    retry: 3,
    staleTime: 1,
    gcTime: 1,
    refetchInterval,
    refetchIntervalInBackground: true,
  })
}
