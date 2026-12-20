import { useEffect, useMemo } from 'react'
import { takerstatusOptions } from '@joinmarket-webui/joinmarket-api-ts/@tanstack/react-query'
import type { SessionResponse, TakerStatusResponse } from '@joinmarket-webui/joinmarket-api-ts/jm'
import { useQuery, type QueryFunction, type QueryKey } from '@tanstack/react-query'
import * as JAM from '@/constants/jam'
import type { SchedulerInfo, TakerInfo } from '@/context/JamSessionInfoContext'
import { useApiClient } from '@/hooks/useApiClient'
import { toTakerStatusInfo } from '@/lib/takerStatus'
import type { WalletFileName } from '@/lib/utils'
import { usePaymentAttemptStore } from '@/store/paymentAttemptStore'

// the time of the request (not of the response) tells whether a snapshot can belong to a payment attempt
const withRequestTime = <TQueryFnData, TQueryKey extends QueryKey>(
  queryFn: QueryFunction<TQueryFnData, TQueryKey> | undefined,
): QueryFunction<{ requestedAt: number; response: TQueryFnData }, TQueryKey> | undefined => {
  if (queryFn === undefined) return undefined
  return async (context) => {
    const requestedAt = Date.now()
    return { requestedAt, response: await queryFn(context) }
  }
}

// only `JamSessionInfoContextProvider` may call this: every caller would start its own polling and effects
export const useTakerInfo = ({
  walletFileName: activeWalletFileName,
  jmSession,
}: {
  walletFileName: WalletFileName | undefined
  jmSession: SessionResponse | undefined
}): { takerInfo: TakerInfo; schedulerInfo: SchedulerInfo } => {
  const client = useApiClient()

  const { state: currentPaymentAttempt, update: setCurrentPaymentAttempt } = usePaymentAttemptStore((store) => store)

  const sessionTakerIsActive = jmSession?.coinjoin_in_process === true

  const paymentAttempt = useMemo(() => {
    const isWalletPayment = currentPaymentAttempt?.walletFileName === activeWalletFileName
    const isCoinJoin = currentPaymentAttempt?.data.isCoinJoin === true
    return isWalletPayment && isCoinJoin ? currentPaymentAttempt : undefined
  }, [currentPaymentAttempt, activeWalletFileName])
  const paymentAttemptCreatedAt = paymentAttempt?.createdAt
  const paymentAttemptIsPending = paymentAttempt !== undefined && paymentAttempt.outcome === undefined

  const takerStatusQueryOptions = useMemo(
    () =>
      takerstatusOptions({
        client,
        path: { walletname: activeWalletFileName || '' },
      }),
    [client, activeWalletFileName],
  )

  const { data: takerStatusData, refetch: refetchTakerStatus } = useQuery({
    queryKey: [
      ...takerStatusQueryOptions.queryKey,
      'withRequestTime',
    ] as unknown as typeof takerStatusQueryOptions.queryKey,
    queryFn: withRequestTime(takerStatusQueryOptions.queryFn),
    enabled: !!activeWalletFileName,
    refetchInterval: (query) => {
      return sessionTakerIsActive || paymentAttemptIsPending || query.state.data?.response.running === true
        ? JAM.RUNNING_COINJOIN_POLLING_INTERVAL
        : false
    },
    refetchIntervalInBackground: true,
    retry: false,
  })

  useEffect(
    function refetchTakerStatusOnTakerStartOrStop() {
      if (!activeWalletFileName) return
      // fetch immediately when a taker starts (or a new payment attempt is made) to
      // replace a snapshot of a previous run, and when it stops to get its final outcome
      refetchTakerStatus().catch(() => {
        // empty on purpose
      })
    },
    [activeWalletFileName, sessionTakerIsActive, paymentAttemptCreatedAt, refetchTakerStatus],
  )

  // ignore a snapshot of a previous run requested before the current payment attempt has been made.
  // snapshots requested afterwards are safe: NG marks the taker as running and clears the previous
  // outcome before responding to `POST /taker/coinjoin` (and `createdAt` is set after it responded)
  const isStaleTakerStatus =
    paymentAttempt !== undefined &&
    takerStatusData !== undefined &&
    takerStatusData.response.running !== true &&
    takerStatusData.requestedAt < paymentAttempt.createdAt
  const liveTakerStatus: TakerStatusResponse | undefined = isStaleTakerStatus ? undefined : takerStatusData?.response
  const takerIsRunning = sessionTakerIsActive || liveTakerStatus?.running === true

  useEffect(
    function keepOutcomeOfPaymentAttempt() {
      // any taker run started afterwards (e.g. by the scheduler) must not be reported as outcome of this attempt
      if (
        paymentAttempt === undefined ||
        paymentAttempt.outcome !== undefined ||
        takerIsRunning ||
        liveTakerStatus === undefined
      )
        return
      setCurrentPaymentAttempt({ ...paymentAttempt, outcome: liveTakerStatus })
    },
    [paymentAttempt, takerIsRunning, liveTakerStatus, setCurrentPaymentAttempt],
  )

  const takerInfo = useMemo<TakerInfo>(() => {
    const takerStatus = paymentAttempt?.outcome ?? liveTakerStatus
    return {
      currentPaymentAttempt: paymentAttempt,
      running: takerIsRunning,
      status: toTakerStatusInfo(takerStatus),
      __raw: takerStatus,
    }
  }, [paymentAttempt, liveTakerStatus, takerIsRunning])

  const schedulerRunning = takerIsRunning && !!jmSession?.schedule
  const schedulerInfo = useMemo<SchedulerInfo>(() => ({ running: schedulerRunning }), [schedulerRunning])

  return { takerInfo, schedulerInfo }
}
