import { useEffect, useMemo, useRef, useState } from 'react'
import {
  tumblerplandeleteMutation,
  tumblerplanMutation,
  tumblerstartMutation,
  tumblerstatusOptions,
  tumblerstopMutation,
} from '@joinmarket-webui/joinmarket-api-ts/@tanstack/react-query'
import type { TumblerPlanRequest } from '@joinmarket-webui/joinmarket-api-ts/jm'
import { useMutation, useQuery } from '@tanstack/react-query'
import { HourglassIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { DevBadge } from '@/components/dev/DevBadge'
import { FeeConfigDialog } from '@/components/settings/fees/FeeConfigDialog'
import { SweepPreconditionAlert } from '@/components/sweep/SweepPreconditionAlert'
import { SweepScheduleProgress } from '@/components/sweep/SweepScheduleProgress'
import { SweepStartConfirmDialog } from '@/components/sweep/SweepStartConfirmDialog'
import { SweepStopConfirmDialog } from '@/components/sweep/SweepStopConfirmDialog'
import { buildSweepPreconditionSummary } from '@/components/sweep/preconditions'
import { isPlanTerminated, toSchedule } from '@/components/sweep/scheduleUtils'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { Balance } from '@/components/ui/jam/Balance'
import { FeeConfigErrorAlert } from '@/components/ui/jam/FeeConfigErrorAlert'
import { OrderbookEmptyAlert } from '@/components/ui/jam/OrderbookEmptyAlert'
import { PageLoading } from '@/components/ui/jam/PageLoading'
import PageTitle from '@/components/ui/jam/PageTitle'
import * as JAM from '@/constants/jam'
import type { TumblerParameters } from '@/constants/jm'
import { useRawJmSession, useJamSessionInfoContext } from '@/context/JamSessionInfoContext'
import { useDetectNetwork, useJamWalletInfoContext } from '@/context/JamWalletInfoContext'
import { useApiClient } from '@/hooks/useApiClient'
import { useFeeConfigValidation } from '@/hooks/useFeeConfigValidation'
import { useQueryOrderbook } from '@/hooks/useQueryOrderbook'
import { useRefreshSession } from '@/hooks/useRefreshSession'
import { getErrorReason } from '@/lib/errorReason'
import { cn, scrollIntoView, type WalletFileName } from '@/lib/utils'
import { useDeveloperMode } from '@/store/jamSettingsStore'
import { Badge } from '../ui/badge'
import { Button } from '../ui/button'
import { Spinner } from '../ui/spinner'
import { SweepForm } from './SweepForm'
import { formValuesToTumblerParameters } from './SweepFormSchema'

interface SweepPageProps {
  walletFileName: WalletFileName
}

const INSECURE_SCHEDULE_TUMBLER_OPTIONS: Partial<TumblerParameters> = {
  time_lambda_seconds: 10,
  stage1_wait_multiplier: 1.5,
  maker_session_seconds: 60,
  mincjamount_sats: 1,
  max_phase_retries: 1,
}

export const SweepPage = ({ walletFileName }: SweepPageProps) => {
  const { t } = useTranslation()
  const client = useApiClient()
  const {
    rescanInfo,
    makerInfo: { running: makerRunning },
    takerInfo: {
      running: takerRunning,
      scheduler: { running: schedulerRunning },
    },
  } = useJamSessionInfoContext()
  const { jmSession } = useRawJmSession()
  const walletInfo = useJamWalletInfoContext()
  const { network } = useDetectNetwork()
  const { enabled: isDeveloperMode } = useDeveloperMode()

  const pageTopElementRef = useRef<HTMLDivElement>(null)
  const scrollToPageTop = () => scrollIntoView(pageTopElementRef, {})

  const [showFeeConfigDialog, setShowFeeConfigDialog] = useState(false)
  const [showScheduleConfirmDialog, setShowScheduleConfirmDialog] = useState<TumblerPlanRequest>()
  const [showStopConfirmDialog, setShowStopConfirmDialog] = useState(false)
  const [alertMessage, setAlertMessage] = useState<string>()
  const {
    hasOrders,
    queryResult: {
      isLoading: orderbookCheckIsLoading,
      isError: orderbookCheckIsError,
      isFetching: orderbookCheckIsFetching,
      refetch: orderbookRefetch,
    },
  } = useQueryOrderbook()

  const feeConfigValidation = useFeeConfigValidation({ walletFileName })

  const preconditionSummary = useMemo(() => {
    const allUtxos = walletInfo.jars.flatMap((jar) => jar.utxos)
    return buildSweepPreconditionSummary(allUtxos)
  }, [walletInfo.jars])

  const getScheduleQuery = useQuery({
    ...tumblerstatusOptions({
      client,
      path: { walletname: walletFileName },
    }),
    refetchInterval: (query) => {
      const currentScheduleStillActive = query.state.data && !isPlanTerminated(query.state.data)
      return schedulerRunning || currentScheduleStillActive ? JAM.RUNNING_SCHEDULE_POLLING_INTERVAL : false
    },
    refetchIntervalInBackground: true,
    retry: false,
  })

  const planSchedule = useMutation({
    ...tumblerplanMutation({ client }),
    retry: false,
    onMutate: () => {
      setAlertMessage(undefined)
    },
    onSettled: async () => {
      scrollToPageTop()
      await getScheduleQuery.refetch()
    },
    onError: (error) => {
      console.error('Plan schedule error:', error)

      const reason = getErrorReason(error, t('global.errors.reason_unknown'))
      const message = t('scheduler.error_planning_schedule_failed', { reason })
      setAlertMessage(message)
      toast.error(message)
    },
  })

  const {
    isPending: startScheduleMutationIsPending,
    isSuccess: startScheduleMutationIsSuccess,
    reset: startScheduleMutationReset,
    mutateAsync: startScheduleMutationMutateAsync,
  } = useMutation({
    ...tumblerstartMutation({
      client,
    }),
    retry: false,
    onMutate: () => {
      setAlertMessage(undefined)
    },
    onSettled: async () => {
      setShowScheduleConfirmDialog(undefined)
      scrollToPageTop()
      await getScheduleQuery.refetch()
    },
    onError: (error) => {
      console.error('Plan schedule error:', error)
      const reason = getErrorReason(error, t('global.errors.reason_unknown'))
      const message = t('scheduler.error_starting_schedule_failed', { reason })
      setAlertMessage(message)
      toast.error(message)
    },
  })

  const {
    isPending: stopScheduleMutationIsPending,
    isSuccess: stopScheduleMutationIsSuccess,
    mutateAsync: stopScheduleMutationMutateAsync,
    reset: stopScheduleMutationReset,
  } = useMutation({
    ...tumblerstopMutation({
      client,
      path: { walletname: walletFileName },
    }),
    retry: false,
    onMutate: () => {
      setAlertMessage(undefined)
    },
    onSettled: async () => {
      scrollToPageTop()
      await getScheduleQuery.refetch()
    },
    onError: (error) => {
      const reason = getErrorReason(error, t('global.errors.reason_unknown'))
      const message = t('scheduler.error_stopping_schedule_failed', { reason })
      setAlertMessage(message)
      toast.error(message)
    },
  })

  const { isPending: deleteScheduleMutationIsPending, mutateAsync: deleteScheduleMutationMutateAsync } = useMutation({
    ...tumblerplandeleteMutation({
      client,
      path: { walletname: walletFileName },
    }),
    retry: false,
    onMutate: () => {
      setAlertMessage(undefined)
      scrollToPageTop()
    },
    onSettled: async () => {
      await getScheduleQuery.refetch()
    },
    onError: (error) => {
      const reason = getErrorReason(error, t('global.errors.reason_unknown'))
      const message = t('scheduler.error_deleting_schedule_failed', { reason })
      setAlertMessage(message)
      toast.error(message)
    },
  })

  const currentSchedule = useMemo(() => {
    if (getScheduleQuery.error || getScheduleQuery.data === undefined) return

    return toSchedule(getScheduleQuery.data, walletInfo.jars)
  }, [getScheduleQuery.error, getScheduleQuery.data, walletInfo.jars])

  const isWaitingSchedulerStart =
    startScheduleMutationIsPending || (startScheduleMutationIsSuccess && !schedulerRunning)
  const waitingForTumblerStatus = takerRunning && getScheduleQuery.isPending
  const singleCoinJoinRunning =
    takerRunning && !schedulerRunning && !isWaitingSchedulerStart && !waitingForTumblerStatus

  const isWaitingSchedulerStop = stopScheduleMutationIsPending || (stopScheduleMutationIsSuccess && schedulerRunning)

  useRefreshSession({
    enabled: isWaitingSchedulerStart || isWaitingSchedulerStop,
    refetchInterval: JAM.WAIT_FOR_UPDATE_SESSION_POLLING_INTERVAL,
    refetchDelay: JAM.WAIT_FOR_UPDATE_SESSION_POLLING_DELAY,
  })

  useEffect(() => {
    if (schedulerRunning && startScheduleMutationIsSuccess) {
      startScheduleMutationReset()
    }
  }, [schedulerRunning, startScheduleMutationIsSuccess, startScheduleMutationReset])

  useEffect(() => {
    if (!schedulerRunning && stopScheduleMutationIsSuccess) {
      stopScheduleMutationReset()
    }
  }, [schedulerRunning, stopScheduleMutationIsSuccess, stopScheduleMutationReset])

  const isOperationDisabled =
    feeConfigValidation.maxFeesConfigMissing ||
    makerRunning ||
    takerRunning ||
    rescanInfo.rescanning ||
    makerRunning ||
    !preconditionSummary.isFulfilled

  const isStartDisabled =
    isOperationDisabled ||
    isWaitingSchedulerStart ||
    isWaitingSchedulerStop ||
    !getScheduleQuery.data ||
    startScheduleMutationIsPending ||
    planSchedule.isPending ||
    deleteScheduleMutationIsPending

  const startSchedule = async () => {
    if (showScheduleConfirmDialog === undefined) return

    await startScheduleMutationMutateAsync({
      path: { walletname: walletFileName },
    })
  }

  const stopSchedule = async () => {
    try {
      await stopScheduleMutationMutateAsync({
        path: { walletname: walletFileName },
      })
    } finally {
      setShowStopConfirmDialog(false)
    }
  }

  const deleteSchedule = async () => {
    await deleteScheduleMutationMutateAsync({
      path: { walletname: walletFileName },
    })
  }

  if (!jmSession || feeConfigValidation.isLoading || walletInfo.isLoading) {
    return <PageLoading />
  }

  return (
    <>
      <FeeConfigDialog
        walletFileName={walletFileName}
        feeConfigValidation={feeConfigValidation}
        open={showFeeConfigDialog}
        onOpenChange={setShowFeeConfigDialog}
      />
      <SweepStartConfirmDialog
        open={showScheduleConfirmDialog !== undefined}
        onOpenChange={() => setShowScheduleConfirmDialog(undefined)}
        onConfirm={startSchedule}
        disabled={isStartDisabled}
        isStarting={isWaitingSchedulerStart}
        totalBalanceInSats={walletInfo.walletBalanceSummary.calculatedAvailableBalanceInSats}
        destinationAddresses={currentSchedule?.summary.externalDestinations.map((it) => it.address)}
        totalActions={currentSchedule?.entries.length}
        estimatedTotalDurationInSeconds={currentSchedule?.summary.estimatedTotalDurationInSeconds}
      />
      <SweepStopConfirmDialog
        open={showStopConfirmDialog}
        onOpenChange={setShowStopConfirmDialog}
        onConfirm={stopSchedule}
        isStopping={isWaitingSchedulerStop}
      />
      <div className="mx-auto max-w-4xl space-y-3 p-4" ref={pageTopElementRef}>
        <PageTitle
          title={
            <>
              {t('scheduler.title')} <Badge variant="muted">{t('global.experimental')}</Badge>
            </>
          }
          subtitle={t('scheduler.subtitle')}
        />

        {(feeConfigValidation.maxFeesConfigMissing || feeConfigValidation.loadError !== null) && (
          <FeeConfigErrorAlert
            onOpenFeeConfig={() => setShowFeeConfigDialog(true)}
            loadError={feeConfigValidation.loadError}
            onRetry={() => {
              feeConfigValidation.refetchAll().catch(() => {
                // a failed retry is reported as load error
              })
            }}
            className="mb-4"
          />
        )}

        {!makerRunning &&
          !singleCoinJoinRunning &&
          !orderbookCheckIsLoading &&
          !orderbookCheckIsError &&
          !hasOrders && <OrderbookEmptyAlert isChecking={orderbookCheckIsFetching} onCheckClick={orderbookRefetch} />}

        {alertMessage && (
          <Alert variant="destructive">
            <AlertTitle>{t('global.error')}</AlertTitle>
            <AlertDescription>{alertMessage}</AlertDescription>
          </Alert>
        )}

        {singleCoinJoinRunning && (
          <Alert variant="warning">
            <HourglassIcon className="motion-safe:animate-pulse" />
            <AlertTitle>{t('send.text_coinjoin_already_running')}</AlertTitle>
          </Alert>
        )}

        {makerRunning && (
          <Alert variant="warning">
            <HourglassIcon className="motion-safe:animate-pulse" />
            <AlertTitle>{t('send.text_maker_running')}</AlertTitle>
          </Alert>
        )}

        {isWaitingSchedulerStart && (
          <Alert>
            <Spinner className="motion-reduce:hidden" />
            <AlertTitle>{t('scheduler.alert_scheduler_starting_title')}</AlertTitle>
          </Alert>
        )}

        {isWaitingSchedulerStop && (
          <Alert>
            <Spinner className="motion-reduce:hidden" />
            <AlertTitle>{t('scheduler.alert_scheduler_stopping_title')}</AlertTitle>
          </Alert>
        )}

        {!isWaitingSchedulerStart && !isWaitingSchedulerStop && !schedulerRunning && (
          <SweepPreconditionAlert summary={preconditionSummary} />
        )}

        {currentSchedule && (
          <>
            {getScheduleQuery.isPending ? (
              <div className="flex flex-1 items-center justify-center">
                <Spinner />
              </div>
            ) : (
              <>
                {schedulerRunning && currentSchedule.summary.status.completed ? (
                  <Alert variant="success">
                    <Spinner className="motion-reduce:hidden" />
                    <AlertTitle>{t('scheduler.progress_done_awaiting_stop')}</AlertTitle>
                  </Alert>
                ) : null}

                <SweepScheduleProgress
                  schedule={currentSchedule}
                  error={getScheduleQuery.data?.error}
                  debug={isDeveloperMode}
                />

                {schedulerRunning && currentSchedule.summary.status.running ? (
                  <Button
                    type="button"
                    onClick={() => setShowStopConfirmDialog(true)}
                    disabled={isWaitingSchedulerStop}
                    size="lg"
                    className="w-full"
                  >
                    {isWaitingSchedulerStop ? (
                      <>
                        <Spinner className="motion-reduce:hidden" />
                        {t('scheduler.button_stop')}
                      </>
                    ) : (
                      t('scheduler.button_stop')
                    )}
                  </Button>
                ) : (
                  <>
                    {!currentSchedule.summary.stale &&
                    (currentSchedule.summary.status.pending || isWaitingSchedulerStart) ? (
                      <Button
                        type="button"
                        onClick={() => {
                          setShowScheduleConfirmDialog(getScheduleQuery.data)
                        }}
                        disabled={isStartDisabled}
                        size="lg"
                        className="w-full"
                      >
                        {isWaitingSchedulerStart ? (
                          <>
                            <Spinner className="motion-reduce:hidden" />
                            {t('scheduler.button_start')}
                          </>
                        ) : (
                          t('scheduler.button_start')
                        )}
                      </Button>
                    ) : null}
                    {!currentSchedule.summary.stale &&
                    currentSchedule.summary.status.pending &&
                    planSchedule.variables?.body ? (
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={() => {
                          void planSchedule.mutateAsync({
                            path: { walletname: walletFileName },
                            body: planSchedule.variables.body,
                          })
                        }}
                        disabled={isStartDisabled}
                        size="lg"
                        className="w-full"
                      >
                        {planSchedule.isPending ? (
                          <>
                            <Spinner className="motion-reduce:hidden" />
                            {t('scheduler.button_plan_renew')}
                          </>
                        ) : (
                          t('scheduler.button_plan_renew')
                        )}
                      </Button>
                    ) : null}

                    <Button
                      type="button"
                      variant={currentSchedule.summary.derivedStatus.terminated ? 'default' : 'ghost'}
                      onClick={() => void deleteSchedule()}
                      disabled={
                        !getScheduleQuery.data ||
                        startScheduleMutationIsPending ||
                        planSchedule.isPending ||
                        deleteScheduleMutationIsPending
                      }
                      size="lg"
                      className="w-full"
                    >
                      {deleteScheduleMutationIsPending ? (
                        <>
                          <Spinner className="motion-reduce:hidden" />
                          {currentSchedule.summary.derivedStatus.terminated ? t('global.done') : t('global.cancel')}
                        </>
                      ) : (
                        <>{currentSchedule.summary.derivedStatus.terminated ? t('global.done') : t('global.cancel')}</>
                      )}
                    </Button>
                  </>
                )}
              </>
            )}
          </>
        )}

        {!currentSchedule && !schedulerRunning && (
          <>
            <Card
              className={cn('transition-all duration-500', {
                'blur-[2px]': takerRunning || makerRunning,
              })}
            >
              <CardContent className="space-y-5">
                <div className="bg-muted/50 flex flex-col items-start justify-between gap-2 rounded-lg border px-4 py-3 sm:flex-row sm:items-center">
                  <div className="min-w-0">
                    <div className="font-medium">{t('scheduler.complete_wallet_title')}</div>
                    <div className="text-muted-foreground text-sm">{t('scheduler.complete_wallet_subtitle')}</div>
                  </div>
                  <div className="shrink-0 font-semibold">
                    <Balance valueString={String(walletInfo.walletBalanceSummary.calculatedAvailableBalanceInSats)} />
                  </div>
                </div>

                <p className="text-muted-foreground text-sm">{t('scheduler.description_destination_addresses')}</p>

                <SweepForm
                  jars={walletInfo.jars}
                  addressSummary={walletInfo.addressSummary}
                  network={network}
                  disabled={isOperationDisabled || isWaitingSchedulerStart || isWaitingSchedulerStop}
                  debug={isDeveloperMode}
                  onSubmit={async (values) => {
                    const parameters: Partial<TumblerParameters> = {
                      ...formValuesToTumblerParameters(values),
                      ...(values.useInsecureTestingSettings && { ...INSECURE_SCHEDULE_TUMBLER_OPTIONS }),
                    }

                    const body: TumblerPlanRequest = {
                      force: true,
                      destinations: values.destinations.map((it) => it.address),
                      parameters,
                    }

                    await planSchedule.mutateAsync({
                      path: { walletname: walletFileName },
                      body,
                    })
                  }}
                />
              </CardContent>
            </Card>
          </>
        )}

        {isDeveloperMode && (
          <Card className="mt-8">
            <CardHeader className="grid">
              <DevBadge className="justify-self-end" />
            </CardHeader>
            <CardContent className="flex flex-col gap-2">
              <div className="overflow-scroll">
                <code className="text-destructive">getScheduleQuery.data:</code>
                <pre className="text-xs">{JSON.stringify(getScheduleQuery.data, null, 2)}</pre>
              </div>
              <div className="overflow-scroll">
                <code className="text-destructive">planSchedule.data:</code>
                <pre className="text-xs">{JSON.stringify(planSchedule.data, null, 2)}</pre>
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </>
  )
}
