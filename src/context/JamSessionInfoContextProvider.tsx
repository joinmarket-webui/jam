import type { PropsWithChildren } from 'react'
import { useEffect, useMemo } from 'react'
import { sessionOptions } from '@joinmarket-webui/joinmarket-api-ts/@tanstack/react-query'
import { useQuery } from '@tanstack/react-query'
import * as JAM from '@/constants/jam'
import { useApiClient } from '@/hooks/useApiClient'
import { useRescanInfo } from '@/hooks/useRescanInfo'
import { useTakerInfo } from '@/hooks/useTakerInfo'
import type { WalletFileName } from '@/lib/utils'
import { useAuthStore } from '@/store/authStore'
import { usePaymentAttemptStore } from '@/store/paymentAttemptStore'
import { JamSessionInfoContext } from './JamSessionInfoContext'
import { toMakerInfo, toWalletSessionInfo } from './sessionDomainInfo'

interface JamSessionInfoContextProviderProps {
  walletFileName?: WalletFileName
}

export const JamSessionInfoContextProvider = ({
  walletFileName,
  children,
}: PropsWithChildren<JamSessionInfoContextProviderProps>) => {
  const authWalletFileName = useAuthStore((store) => store.state?.walletFileName)
  const activeWalletFileName = walletFileName ?? authWalletFileName

  const client = useApiClient()

  // the query cache is the single source of truth for the session
  const { data: jmSession, refetch: refetchSessionData } = useQuery({
    ...sessionOptions({
      client,
    }),
    enabled: true,
    retry: 3,
    staleTime: 1,
    gcTime: 1,
    refetchInterval: JAM.JAM_JM_SESSION_REFRESH_INTERVAL,
    refetchIntervalInBackground: true,
  })

  useEffect(
    function refetchOnWalletLockOrUnlock() {
      const abortCtrl = new AbortController()
      refetchSessionData().catch(() => {
        if (abortCtrl.signal.aborted) return
        console.warn('Error while refreshing session data after auth wallet change.')
      })
      return () => abortCtrl.abort()
    },
    [authWalletFileName, refetchSessionData],
  )

  const { takerInfo, schedulerInfo } = useTakerInfo({ walletFileName: activeWalletFileName, jmSession })

  const setCurrentPaymentAttempt = usePaymentAttemptStore((store) => store.update)
  const clearCurrentPaymentAttempt = usePaymentAttemptStore((store) => store.clear)

  // memoized on the single fields, so that a poll that changes other fields of the session creates no new objects
  const makerRunning = jmSession?.maker_running
  const makerNickname = jmSession?.nickname
  const makerOfferList = jmSession?.offer_list
  const makerInfo = useMemo(
    () => toMakerInfo({ maker_running: makerRunning ?? false, nickname: makerNickname, offer_list: makerOfferList }),
    [makerRunning, makerNickname, makerOfferList],
  )

  const sessionLoaded = jmSession !== undefined
  const sessionActive = jmSession?.session
  const sessionWalletName = jmSession?.wallet_name
  const walletSessionInfo = useMemo(
    () =>
      toWalletSessionInfo(
        sessionLoaded ? { session: sessionActive ?? false, wallet_name: sessionWalletName } : undefined,
      ),
    [sessionLoaded, sessionActive, sessionWalletName],
  )

  const rescanInfo = useRescanInfo({
    walletFileName: activeWalletFileName,
    jmSession,
    refetchSession: refetchSessionData,
  })

  const value = {
    blockHeight: jmSession?.block_height ?? undefined,
    takerInfo,
    schedulerInfo,
    makerInfo,
    walletSessionInfo,
    rescanInfo,
    setCurrentPaymentAttempt,
    clearCurrentPaymentAttempt,
  }

  return <JamSessionInfoContext.Provider value={value}>{children}</JamSessionInfoContext.Provider>
}
