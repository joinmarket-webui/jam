import { useCallback, useMemo, useState } from 'react'
import { useQueries, type UseQueryResult } from '@tanstack/react-query'
import { FEE_CONFIG_KEYS, type ConfigValue, type FeeConfigName } from '@/constants/jm'
import { useApiClient } from '@/hooks/useApiClient'
import {
  isMaxFeesConfigMissing,
  toJamFeeConfigValues,
  type JamFeeConfigValues,
  type JmRawFeeConfigValues,
} from '@/lib/feeConfig'
import type { WalletFileName } from '@/lib/utils'
import { jmConfigQueryOptions, useJmConfig } from './useJmConfig'

const FEE_CONFIG_NAMES = Object.keys(FEE_CONFIG_KEYS) as FeeConfigName[]

// module level, so the combined result is only recomputed when one of the queries changes
const combineFeeConfigQueries = (results: UseQueryResult<ConfigValue>[]) => ({
  jmRawFeeConfigValues: Object.fromEntries(
    FEE_CONFIG_NAMES.map((name, index) => [name, results[index]?.data?.value ?? undefined]),
  ) as JmRawFeeConfigValues,
  // a value has not been loaded yet (it is reported as loading, but still counts as missing)
  isPending: results.some((it) => it.isPending),
  // an unset value is loaded as empty value: an error means it could not be loaded at all
  loadError: results.find((it) => it.isError)?.error ?? null,
})

// Debug flag to force fee config missing error for testing
const DEFAULT_FORCE_FEE_CONFIG_MISSING = import.meta.env.DEV && import.meta.env.VITE_FORCE_FEE_CONFIG_MISSING === 'true'

interface UseFeeConfigValidationProps {
  walletFileName: WalletFileName
  forceFeeConfigMissing?: boolean
}

export const useFeeConfigValidation = ({
  walletFileName,
  forceFeeConfigMissing = DEFAULT_FORCE_FEE_CONFIG_MISSING,
}: UseFeeConfigValidationProps) => {
  const client = useApiClient()
  const { refetch: refetchConfig } = useJmConfig({ walletFileName })
  const [isFetching, setIsFetching] = useState(false)

  // values are loaded when first used, and refetched explicitly after they have been changed (see `refetchAll`)
  const { jmRawFeeConfigValues, isPending, loadError } = useQueries({
    queries: FEE_CONFIG_NAMES.map((name) =>
      jmConfigQueryOptions({ client, walletFileName, key: FEE_CONFIG_KEYS[name] }),
    ),
    combine: combineFeeConfigQueries,
  })

  const feeConfigValues = useMemo<JamFeeConfigValues>(
    () => toJamFeeConfigValues(jmRawFeeConfigValues),
    [jmRawFeeConfigValues],
  )

  const refetchAll = useCallback(async () => {
    setIsFetching(true)
    try {
      return await Promise.all(Object.values(FEE_CONFIG_KEYS).map((it) => refetchConfig(it)))
    } finally {
      setIsFetching(false)
    }
  }, [refetchConfig])

  const maxFeesConfigMissing = useMemo(() => {
    // values that are not loaded yet count as missing: collaborative transactions must not be started without them
    // Debug: Force the error for testing
    if (forceFeeConfigMissing) {
      return true
    }

    return isMaxFeesConfigMissing(feeConfigValues)
  }, [feeConfigValues, forceFeeConfigMissing])

  return {
    feeConfigValues,
    jmRawFeeConfigValues,
    maxFeesConfigMissing,
    refetchAll,
    isLoading: isFetching || isPending,
    // the values have not been loaded yet (unlike `isLoading`, not set while loaded values are refetched)
    isPending,
    loadError,
  }
}
