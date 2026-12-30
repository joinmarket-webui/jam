import { useMemo, useState, type Dispatch, type SetStateAction } from 'react'
import { useQuery } from '@tanstack/react-query'
import { type WalletRefetchOptions } from '@/context/JamWalletInfoContext'
import { type Utxo, type UtxoId } from '@/hooks/useQueryUtxos'
import { type WalletFileName } from '@/lib/utils'
import type { Milliseconds } from '@/types/global'

// Delaying the poll requests gives the wallet some time to synchronize
// the utxo set and reduces amount of http requests
const WAIT_FOR_UTXOS_TO_BE_SPENT_DEFAULT_DELAY: Milliseconds = 1_000
const EMPTY_WAIT_UTXO_IDS: UtxoId[] = []

export const useWaitForUtxosToBeSpent = ({
  refetch,
  walletFileName,
  utxos,
  delay = WAIT_FOR_UTXOS_TO_BE_SPENT_DEFAULT_DELAY,
  resetOnErrors = true,
}: {
  refetch: (options?: WalletRefetchOptions) => Promise<unknown>
  walletFileName: WalletFileName
  utxos: Utxo[]
  delay?: number
  resetOnErrors?: boolean
}): [UtxoId[], Dispatch<SetStateAction<UtxoId[]>>] => {
  const [rawWaitForUtxosToBeSpent, setRawWaitForUtxosToBeSpent] = useState<UtxoId[]>([])

  const utxosStillPresent = useMemo(() => {
    if (rawWaitForUtxosToBeSpent.length === 0) {
      return rawWaitForUtxosToBeSpent
    }

    const outputs = new Set(utxos.map((it) => it.utxo))
    const filtered = rawWaitForUtxosToBeSpent.filter((it) => outputs.has(it))
    return filtered.length === rawWaitForUtxosToBeSpent.length ? rawWaitForUtxosToBeSpent : filtered
  }, [rawWaitForUtxosToBeSpent, utxos])

  const { error: waitForUtxosToBeSpentQueryError } = useQuery({
    queryKey: ['wait-for-utxos-to-be-spent', refetch, walletFileName, delay, resetOnErrors, ...utxosStillPresent],
    queryFn: async ({ signal }) => {
      try {
        return await refetch({ delayBefore: delay, signal })
      } catch (error) {
        if (resetOnErrors === true) {
          setRawWaitForUtxosToBeSpent(EMPTY_WAIT_UTXO_IDS)
        }
        throw error
      }
    },
    enabled: utxosStillPresent.length > 0,
    refetchInterval: 21, // refetch as soon as possible
    refetchIntervalInBackground: true,
  })

  const waitForUtxosToBeSpent =
    waitForUtxosToBeSpentQueryError !== null && resetOnErrors === true ? EMPTY_WAIT_UTXO_IDS : utxosStillPresent

  return [waitForUtxosToBeSpent, setRawWaitForUtxosToBeSpent]
}
