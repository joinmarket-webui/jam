import { getrescaninfoOptions } from '@joinmarket-webui/joinmarket-api-ts/@tanstack/react-query'
import { rescanblockchain } from '@joinmarket-webui/joinmarket-api-ts/jm'
import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query'
import { JAM_RESCAN_PROGRESS_INTERVAL } from '@/constants/jam'
import { useApiClient } from '@/hooks/useApiClient'
import { buildAuthHeaderMap, type ApiToken } from '@/lib/config'
import type { WalletFileName } from '@/lib/utils'

type ApiClient = ReturnType<typeof useApiClient>

export const rescanStatusQueryOptions = ({
  client,
  walletFileName,
}: {
  client: ApiClient
  walletFileName: WalletFileName
}) =>
  queryOptions({
    ...getrescaninfoOptions({ client, path: { walletname: walletFileName } }),
    // poll only while a rescan is running
    refetchInterval: (query) => (query.state.data?.rescanning === true ? JAM_RESCAN_PROGRESS_INTERVAL : false),
    refetchIntervalInBackground: true,
  })

export const START_RESCAN_MUTATION_KEY = ['startRescan'] as const

interface StartRescanVariables {
  walletFileName: WalletFileName
  blockHeight: number
  // only needed while the token is not in the auth store yet (e.g. right after importing a wallet)
  token?: ApiToken
}

export const useStartRescan = () => {
  const client = useApiClient()
  const queryClient = useQueryClient()

  return useMutation({
    mutationKey: START_RESCAN_MUTATION_KEY,
    mutationFn: async ({ walletFileName, blockHeight, token }: StartRescanVariables) => {
      const { data } = await rescanblockchain({
        client,
        path: { walletname: walletFileName, blockheight: blockHeight },
        headers: token === undefined ? undefined : buildAuthHeaderMap(token),
        throwOnError: true,
      })
      return data
    },
    // JoinMarket NG reports the rescan as soon as it has accepted the request
    onSuccess: (_data, { walletFileName }) => {
      void queryClient.invalidateQueries({ queryKey: rescanStatusQueryOptions({ client, walletFileName }).queryKey })
    },
    retry: false,
  })
}
