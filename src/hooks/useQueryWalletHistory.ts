import { useCallback, useEffect } from 'react'
import { wallethistoryOptions } from '@joinmarket-webui/joinmarket-api-ts/@tanstack/react-query'
import type { HistoryEntry, WalletHistoryResponse } from '@joinmarket-webui/joinmarket-api-ts/jm'
import { useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query'
import { isDevMode } from '@/constants/debugFeatures'
import { useRawJmSession } from '@/context/JamSessionInfoContext'
import { useApiClient } from '@/hooks/useApiClient'
import { withQueryDelay } from '@/lib/queryClient'
import type { WalletFileName } from '@/lib/utils'

export type { HistoryEntry } from '@joinmarket-webui/joinmarket-api-ts/jm'

export type UseQueryWalletHistoryResult = {
  history: HistoryEntry[]
  queryResult: UseQueryResult<WalletHistoryResponse, unknown>
}

interface UseQueryWalletHistoryProps {
  walletFileName: WalletFileName
  limit?: number
  enabled?: boolean
  utxosHashHex?: string
}

const EMPTY_HISTORY: HistoryEntry[] = []

export function useQueryWalletHistory({
  walletFileName,
  limit,
  enabled = true,
  utxosHashHex = '',
}: UseQueryWalletHistoryProps): UseQueryWalletHistoryResult {
  const client = useApiClient()
  const { jmSession } = useRawJmSession()

  const queryOptions = wallethistoryOptions({
    client,
    path: { walletname: walletFileName || '' },
    query: { limit },
    meta: {
      cacheBuster: utxosHashHex,
    },
  })

  const currentQueryKey = queryOptions.queryKey[0]

  const queryResult = useQuery({
    ...queryOptions,
    queryFn: withQueryDelay(queryOptions.queryFn, {
      // simulate slow mainnet responses in dev mode
      throttle: isDevMode() ? 210 : 0,
    }),
    enabled: enabled && !!walletFileName && !!jmSession?.session,
    // `limit` is part of the query key, so "load more" starts a new query: keep showing the
    // rows already loaded until the larger page arrives instead of falling back to loading,
    // but only when the previous query belongs to the same wallet and backend.
    placeholderData: (previousData, previousQuery) => {
      const previousQueryKey = previousQuery?.queryKey[0]
      if (
        !previousQueryKey ||
        !currentQueryKey.path?.walletname ||
        previousQueryKey._id !== currentQueryKey._id ||
        previousQueryKey.baseUrl !== currentQueryKey.baseUrl ||
        previousQueryKey.path?.walletname !== currentQueryKey.path.walletname
      ) {
        return undefined
      }
      return previousData
    },
  })

  const { refetch } = queryResult

  useEffect(() => {
    if (utxosHashHex && enabled) {
      void refetch()
    }
  }, [utxosHashHex, enabled, refetch])

  return {
    history: queryResult.data?.history ?? EMPTY_HISTORY,
    queryResult,
  }
}

/**
 * Returns a function that fetches the complete wallet history (no `limit`).
 * Use it for exports: `useQueryWalletHistory` only holds the rows currently
 * loaded for display.
 */
export function useFetchFullWalletHistory(walletFileName: WalletFileName) {
  const client = useApiClient()
  const queryClient = useQueryClient()

  return useCallback(async (): Promise<HistoryEntry[]> => {
    const data = await queryClient.fetchQuery({
      ...wallethistoryOptions({
        client,
        path: { walletname: walletFileName },
      }),
      staleTime: 0,
    })
    return data.history ?? []
  }, [client, queryClient, walletFileName])
}
