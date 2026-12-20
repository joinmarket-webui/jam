import { useCallback } from 'react'
import { configget } from '@joinmarket-webui/joinmarket-api-ts/jm'
import { queryOptions, useQueryClient } from '@tanstack/react-query'
import type { ConfigKey, ConfigValue } from '@/constants/jm'
import { useApiClient } from '@/hooks/useApiClient'
import type { WalletFileName } from '@/lib/utils'

type ApiClient = ReturnType<typeof useApiClient>

interface JmConfigQueryProps {
  client: ApiClient
  walletFileName: WalletFileName
  key: ConfigKey
}

export const jmConfigQueryOptions = ({ client, walletFileName, key }: JmConfigQueryProps) =>
  queryOptions({
    queryKey: ['jmConfig', walletFileName, key] as const,
    queryFn: async ({ signal }): Promise<ConfigValue> => {
      const { data } = await configget({
        client,
        path: { walletname: walletFileName },
        body: { section: key.section, field: key.field },
        signal,
        throwOnError: true,
      })
      return { key, value: data.configvalue || null }
    },
    // config values only change when they are set, which triggers a refetch explicitly. they are kept while no
    // component uses them, e.g. so that forms start with them (the query cache is cleared on logout)
    staleTime: Infinity,
    gcTime: Infinity,
    retry: 3,
  })

interface UseJmConfigProps {
  walletFileName: WalletFileName
}

export const useJmConfig = ({ walletFileName }: UseJmConfigProps) => {
  const client = useApiClient()
  const queryClient = useQueryClient()

  const get = useCallback(
    (key: ConfigKey): ConfigValue | null =>
      queryClient.getQueryData(jmConfigQueryOptions({ client, walletFileName, key }).queryKey) ?? null,
    [queryClient, client, walletFileName],
  )

  const refetch = useCallback(
    async (key: ConfigKey): Promise<ConfigValue> => {
      const options = jmConfigQueryOptions({ client, walletFileName, key })
      // a running request might have started before the value changed, e.g. before new fee
      // values were saved: cancel it (its callers get a `CancelledError`) instead of reusing it
      await queryClient.cancelQueries({ queryKey: options.queryKey, exact: true })
      return await queryClient.fetchQuery({ ...options, staleTime: 0 })
    },
    [queryClient, client, walletFileName],
  )

  const fetchIfMissing = useCallback(
    async (key: ConfigKey): Promise<ConfigValue> =>
      await queryClient.ensureQueryData(jmConfigQueryOptions({ client, walletFileName, key })),
    [queryClient, client, walletFileName],
  )

  return {
    get,
    refetch,
    fetchIfMissing,
  }
}
