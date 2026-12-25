import type { ComponentProps } from 'react'
import { useCallback, useMemo } from 'react'
import { getlogsOptions } from '@joinmarket-webui/joinmarket-api-ts/@tanstack/react-query'
import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { useStore } from 'zustand'
import { Alert } from '@/components/ui/alert'
import * as JAM from '@/constants/jam'
import { useApiClient } from '@/hooks/useApiClient'
import { getErrorReason } from '@/lib/errorReason'
import { authStore } from '@/store/authStore'

const JMWALLETD_LOG_FILE_NAME = 'jmwalletd_stdout.log'

interface SimpleAlert {
  variant: ComponentProps<typeof Alert>['variant']
  message: string
}

interface UseJmwalletdStdoutLogParameters {
  enabled?: boolean
  enableAutoFollow?: boolean
}

export function useJmwalletdStdoutLog({
  enabled = true,
  enableAutoFollow = false,
}: UseJmwalletdStdoutLogParameters = {}) {
  const { t } = useTranslation()
  const client = useApiClient()
  const token = useStore(authStore, (state) => state.state?.auth?.token)

  const {
    refetch: logQueryRefetch,
    isFetching,
    isFetched: logQueryIsFetched,
    data: logQueryData,
    error: logQueryError,
  } = useQuery({
    // The query key does not include the token, so token refreshes do not flash back to "loading".
    ...getlogsOptions({ client }),
    enabled: enabled && token !== undefined,
    retry: false,
    refetchOnWindowFocus: false,
    // Poll logs continuously only when auto-follow is enabled.
    refetchInterval: (query) => {
      if (!enabled || !enableAutoFollow || token === undefined || query.state.error) return false
      return JAM.JMWALLETD_LOGS_POLLING_INTERVAL
    },
    // Keep previous data during refetch to prevent content flicker on slower networks.
    placeholderData: (previousData) => previousData,
  })

  const alert = useMemo<SimpleAlert | undefined>(() => {
    if (!enabled) return undefined

    if (token === undefined) {
      return {
        variant: 'destructive',
        message: t('logs.error_no_auth_token'),
      }
    }

    if (!logQueryError) return undefined

    const reason = getErrorReason(logQueryError, t('global.errors.reason_unknown'))
    const errorMessage = t('logs.error_loading_logs_failed', { reason })

    return {
      variant: 'warning',
      message: errorMessage,
    }
  }, [enabled, logQueryError, t, token])

  const isInitialized = useMemo(() => {
    if (!enabled) return false
    if (token === undefined) return true
    // Once we have data, stay initialized even while background refetches are in flight.
    return logQueryIsFetched || logQueryData !== undefined
  }, [enabled, logQueryData, logQueryIsFetched, token])

  const refresh = useCallback(async () => {
    if (enabled === false || token === undefined) return
    await logQueryRefetch()
  }, [logQueryRefetch, token, enabled])

  // A refetch without data clears the error, so the finished first request is what keeps retry available.
  const canRetry = enabled && token !== undefined && logQueryIsFetched && logQueryData === undefined

  return {
    alert,
    isInitialized,
    isFetching,
    canRetry,
    logFileContent: logQueryData,
    refresh,
    fileName: JMWALLETD_LOG_FILE_NAME,
  }
}
