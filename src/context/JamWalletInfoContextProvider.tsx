import { useMemo, type PropsWithChildren } from 'react'
import { bytesToHex } from '@noble/hashes/utils.js'
import { CancelledError, useMutation } from '@tanstack/react-query'
import { useQueryDisplayWallet } from '@/hooks/useQueryDisplayWallet'
import { useQueryUtxos, type Utxo } from '@/hooks/useQueryUtxos'
import { useWaitForUtxosToBeSpent } from '@/hooks/useWaitForUtxosToBeSpent'
import { toBalanceSummary } from '@/lib/balanceSummary'
import * as fb from '@/lib/fidelityBondUtils'
import { delayedPromise, walletDisplayName, type WalletFileName } from '@/lib/utils'
import {
  combinedUtxosHash,
  detectNetwork,
  toAccountSummary,
  toAddressSummary,
  toFidelityBondSummary,
  toJars,
} from '@/lib/walletSummary'
import {
  JamWalletInfoContext,
  type AccountSummary,
  type AddressSummary,
  type WalletRefetchOptions,
} from './JamWalletInfoContext'

const EMPTY_ADDRESS_SUMMARY = {} as AddressSummary
const EMPTY_ACCOUNT_SUMMARY = {} as AccountSummary

interface JamWalletInfoContextProviderProps {
  walletFileName: WalletFileName
}

export const JamWalletInfoContextProvider = ({
  walletFileName,
  children,
}: PropsWithChildren<JamWalletInfoContextProviderProps>) => {
  const { utxos, queryResult: utxosQueryResult } = useQueryUtxos({ walletFileName })
  const utxosHashHex = useMemo(() => bytesToHex(combinedUtxosHash(utxos)), [utxos])
  const { queryResult: displayWalletQueryResult, ...displayWalletQuery } = useQueryDisplayWallet({
    walletFileName,
    utxosHashHex,
  })

  const walletBalanceSummary = toBalanceSummary(utxos)

  const jars = toJars(utxos)

  const fidelityBondSummary = toFidelityBondSummary(utxos)
  const accountSummary = useMemo(
    () =>
      displayWalletQuery.walletInfo === undefined
        ? EMPTY_ACCOUNT_SUMMARY
        : toAccountSummary(displayWalletQuery.walletInfo),
    [displayWalletQuery.walletInfo],
  )
  const addressSummary = useMemo(
    () => (accountSummary === EMPTY_ACCOUNT_SUMMARY ? EMPTY_ADDRESS_SUMMARY : toAddressSummary(accountSummary)),
    [accountSummary],
  )
  const hasEligibleFidelityBondUtxo = utxos.some((utxo) =>
    fb.utxo.isEligibleForCreation(utxo, addressSummary[utxo.address]?.status),
  )

  const detectedNetwork = useMemo(() => detectNetwork(addressSummary, utxos), [utxos, addressSummary])

  const maxJarAvailableBalance = Math.max(0, ...jars.map((jar) => jar.balanceSummary.calculatedAvailableBalanceInSats))

  const { mutateAsync: refetchMutateAsync, isPending: refetchIsPending } = useMutation({
    scope: {
      id: ['wallet-refetch', walletFileName].join('-'),
    },
    mutationFn: async (options?: WalletRefetchOptions) => {
      if (options?.delayBefore !== undefined && options.delayBefore > 0) {
        await delayedPromise(options.delayBefore)
        if (options.signal?.aborted === true) {
          throw new CancelledError()
        }
      }

      return await utxosQueryResult
        .refetch({ throwOnError: true })
        .then((utxos) => displayWalletQueryResult.refetch({ throwOnError: true }).then(() => utxos))
        .then((utxos) => toBalanceSummary((utxos.data?.utxos || []) as Utxo[]))
    },
    retry: false,
  })

  const [waitForUtxosToBeSpent, setWaitForUtxosToBeSpent] = useWaitForUtxosToBeSpent({
    refetch: refetchMutateAsync,
    walletFileName,
    utxos,
  })

  const value = {
    walletName: walletFileName ? walletDisplayName(walletFileName) : null,
    walletBalanceSummary: walletBalanceSummary,
    maxJarAvailableBalance,
    hasEligibleFidelityBondUtxo,
    fidelityBondSummary,
    addressSummary,
    accountSummary,
    jars,
    utxosHashHex,

    waitForUtxosToBeSpent,
    setWaitForUtxosToBeSpent,

    detectedNetwork,

    // `isPending` instead of `isLoading`: the queries are disabled until the wallet session is active
    isLoading: utxosQueryResult.isPending || displayWalletQueryResult.isPending,
    isFetching: refetchIsPending || utxosQueryResult.isFetching || displayWalletQueryResult.isFetching,
    error: utxosQueryResult.error || displayWalletQueryResult.error,
    refetch: refetchMutateAsync,
  }

  return <JamWalletInfoContext.Provider value={value}>{children}</JamWalletInfoContext.Provider>
}
