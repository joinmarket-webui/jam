import { lockwallet } from '@joinmarket-webui/joinmarket-api-ts/jm'
import { useMutation } from '@tanstack/react-query'
import { useApiClient } from '@/hooks/useApiClient'
import { queryClient, withMutationDelay } from '@/lib/queryClient'
import type { WalletFileName } from '@/lib/utils'

interface UseLockWalletProps {
  walletFileName: WalletFileName
}

export const useLockWallet = ({ walletFileName }: UseLockWalletProps) => {
  const client = useApiClient()
  return useMutation(
    {
      scope: { id: 'lock-wallet' },
      // Call the API directly instead of refetching a query: the backend revokes the token before it
      // finished locking, so a concurrent request can fail with 401 and clear the query cache, which
      // would cancel a pending query and report a failure although the wallet has been locked.
      mutationFn: withMutationDelay(
        async () => {
          const { data } = await lockwallet({
            client,
            path: { walletname: walletFileName },
            throwOnError: true,
          })
          return data
        },
        {
          throttle: 210,
        },
      ),
      retry: false,
    },
    queryClient,
  )
}
