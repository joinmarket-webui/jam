import { useEffect, useMemo, useRef, useState } from 'react'
import {
  directsendMutation,
  docoinjoinMutation,
  stopcoinjoinOptions,
} from '@joinmarket-webui/joinmarket-api-ts/@tanstack/react-query'
import type { DirectSendRequest, DirectSendResponse, DoCoinjoinRequest } from '@joinmarket-webui/joinmarket-api-ts/jm'
import { useMutation, useQuery } from '@tanstack/react-query'
import { AlertTriangleIcon, CheckCircle2Icon, HourglassIcon, ListFilterIcon } from 'lucide-react'
import type { SubmitHandler } from 'react-hook-form'
import { Trans, useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import { FeeConfigDialog } from '@/components/settings/fees/FeeConfigDialog'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { FeeConfigErrorAlert } from '@/components/ui/jam/FeeConfigErrorAlert'
import { PageLoading } from '@/components/ui/jam/PageLoading'
import PageTitle from '@/components/ui/jam/PageTitle'
import * as JAM from '@/constants/jam'
import { routes } from '@/constants/routes'
import { useJamSessionInfoContext } from '@/context/JamSessionInfoContext'
import {
  useAddressSummary,
  useJamWalletInfoContext,
  useJars,
  useWalletBalanceSummary,
} from '@/context/JamWalletInfoContext'
import { useApiClient } from '@/hooks/useApiClient'
import { useFeeConfigValidation } from '@/hooks/useFeeConfigValidation'
import { useJmConfig } from '@/hooks/useJmConfig'
import type { UtxoId } from '@/hooks/useQueryUtxos'
import { useRefreshSession } from '@/hooks/useRefreshSession'
import { useUtxoSelectionDialog } from '@/hooks/useUtxoSelectionDialog'
import { getErrorReason, isResponseMissing } from '@/lib/errorReason'
import * as fb from '@/lib/fidelityBondUtils'
import { withMutationDelay } from '@/lib/queryClient'
import { cn, delayedPromise, scrollIntoView, type WalletFileName } from '@/lib/utils'
import { useDeveloperMode } from '@/store/jamSettingsStore'
import { jmTxStore, type JmTxInfo } from '@/store/jmTxStore'
import type { JarIndex } from '@/types/global'
import { Button } from '../ui/button'
import { Card, CardContent } from '../ui/card'
import { Spinner } from '../ui/spinner'
import { PaymentAbortDialog } from './PaymentAbortDialog'
import PaymentConfirmDialog from './PaymentConfirmDialog'
import { SendForm } from './SendForm'
import { ERROR_SOURCE_JAR_NEEDS_MANUAL_COIN_CONTROL } from './SendForm.schema'
import { TakerStatusCard } from './TakerStatusCard'
import { UtxoSelectionDialog } from './UtxoSelectionDialog'
import { buildCollaborativeSendRequest, buildNonCollaborativeSendRequest } from './collaborativeSend'
import type { SendFormValues } from './types'

interface SimpleAlert {
  variant: React.ComponentProps<typeof Alert>['variant']
  title: string
  description: string
}

type DirectSendResult = {
  request: DirectSendRequest
  response: DirectSendResponse
}
type CollaborativeSendResult = {
  request: DoCoinjoinRequest
  response: unknown
}

interface SendPageProps {
  walletFileName: WalletFileName
}

export const SendPage = ({ walletFileName }: SendPageProps) => {
  const { t } = useTranslation()
  const client = useApiClient()
  const { fetchIfMissing } = useJmConfig({ walletFileName })
  const {
    isLoading: walletInfoIsLoading,
    isFetching: walletInfoIsFetching,
    utxosHashHex,
    waitForUtxosToBeSpent,
    setWaitForUtxosToBeSpent,
    refetch: refetchWalletInfo,
  } = useJamWalletInfoContext()
  const {
    walletSessionInfo: { loaded: sessionLoaded },
    makerInfo: { running: makerRunning },
    takerInfo,
    schedulerInfo,
    rescanInfo,
    setCurrentPaymentAttempt,
    clearCurrentPaymentAttempt,
  } = useJamSessionInfoContext()

  const takerRunning = takerInfo.running
  // the outcome is kept with the attempt, as a taker started afterwards (e.g. by the scheduler) is unrelated to it
  const paymentAttemptEnded = takerInfo.currentPaymentAttempt?.outcome !== undefined
  const schedulerRunning = schedulerInfo.running

  const { enabled: isDeveloperMode } = useDeveloperMode()

  const pageTopElementRef = useRef<HTMLDivElement>(null)
  const scrollToPageTop = () => scrollIntoView(pageTopElementRef, {})

  const [formId, setFormId] = useState<number>(0)
  const [formInitialValues, setFormInitialValues] = useState<Partial<SendFormValues>>()
  const resetForm = (initialValues?: Partial<SendFormValues>) => {
    setFormInitialValues(initialValues)
    setFormId((current) => current + 1)
  }
  const feeConfigValidation = useFeeConfigValidation({ walletFileName })
  const [showFeeConfigDialog, setShowFeeConfigDialog] = useState(false)
  const [showPaymentConfirmDialog, setShowPaymentConfirmDialog] = useState(false)
  const [showAbortCoinjoinDialog, setShowAbortCoinjoinDialog] = useState(false)
  const [sendFromValuesAwaitingConfirmation, setSendFromValuesAwaitingConfirmation] = useState<SendFormValues>()
  const [nonCollaborativePaymentSuccessInfoAlert, setNonCollaborativePaymentSuccessInfoAlert] = useState<SimpleAlert>()
  const [paymentOutcomeUnknown, setPaymentOutcomeUnknown] = useState(false)
  const [minimumCollaborators, setMinimumCollaborators] = useState<number>()
  const [collaborativeFlowError, setCollaborativeFlowError] = useState<string>()
  const [sourceJarIndex, setSourceJarIndex] = useState<JarIndex>()

  const { addressSummary } = useAddressSummary()
  const { walletBalanceSummary } = useWalletBalanceSummary()
  const { jars } = useJars()

  const sourceJar = useMemo(() => {
    if (sourceJarIndex === undefined) return
    return jars.find((it) => it.jarIndex === sourceJarIndex)
  }, [jars, sourceJarIndex])

  const { onOpenUtxoSelector, ...utxoSelectionDialog } = useUtxoSelectionDialog({
    walletFileName,
    sourceJar,
    addressSummary,
  })

  const availableUtxosForPayment = useMemo(() => {
    const isCoinJoin = sendFromValuesAwaitingConfirmation?.isCoinJoin ?? true // assume true
    return (sourceJar?.utxos || [])
      .filter((utxo) => !utxo.frozen)
      .filter((utxo) => !fb.utxo.isLocked(utxo))
      .filter((utxo) => (isCoinJoin ? true : !fb.utxo.isFidelityBond(utxo)))
      .toSorted((a, b) => a.confirmations - b.confirmations)
  }, [sourceJar, sendFromValuesAwaitingConfirmation?.isCoinJoin])

  const destinationJar = useMemo(() => {
    const destinationJarIndex = sendFromValuesAwaitingConfirmation?.destination?.fromJar
    if (destinationJarIndex === undefined) return
    return jars.find((it) => it.jarIndex === destinationJarIndex)
  }, [jars, sendFromValuesAwaitingConfirmation])

  // the payment might have been sent: do not keep the values, as a retry could pay twice
  const onPaymentOutcomeUnknown = () => {
    setPaymentOutcomeUnknown(true)
    toast.warning(t('send.alert_payment_outcome_unknown_title'))
    resetForm()
    refetchWalletInfo().catch(() => {
      // empty on purpose
    })
  }

  const directSendMutation = useMutation({
    ...directsendMutation({ client }),
    retry: false,
  })

  const {
    isPending: startCoinjoinMutationIsPending,
    isSuccess: startCoinjoinMutationIsSuccess,
    mutateAsync: startCoinjoinMutationMutateAsync,
    reset: startCoinjoinMutationReset,
  } = useMutation({
    ...docoinjoinMutation({ client }),
    retry: false,
    onMutate: () => {
      setCollaborativeFlowError(undefined)
    },
    onSuccess: () => {
      toast.info(t('send.alert_collaborative_starting'))
    },
    onError: (error) => {
      if (isResponseMissing(error)) {
        onPaymentOutcomeUnknown()
        return
      }
      const reason = getErrorReason(error, t('global.errors.reason_unknown'))
      const message = t('send.error_starting_collaborative_transaction', { reason })
      setCollaborativeFlowError(message)
      toast.error(message)
    },
  })
  const stopCoinjoinQueryOptions = stopcoinjoinOptions({
    client,
    path: { walletname: walletFileName },
  })
  const stopCoinjoinQuery = useQuery({
    ...stopCoinjoinQueryOptions,
    enabled: false,
    retry: false,
    staleTime: 1,
    gcTime: 1,
  })
  const {
    isPending: stopCoinjoinMutationIsPending,
    isSuccess: stopCoinjoinMutationIsSuccess,
    mutateAsync: stopCoinjoinMutationMutateAsync,
    reset: stopCoinjoinMutationReset,
  } = useMutation({
    mutationFn: async () => {
      const result = await stopCoinjoinQuery.refetch({ throwOnError: true })
      await delayedPromise(210) // avoid flickering
      return result
    },
    retry: false,
    onMutate: () => {
      setCollaborativeFlowError(undefined)
    },
    onSuccess: () => {
      toast.info(t('send.alert_collaborative_stopping'))
    },
    onError: (error: unknown) => {
      const reason = getErrorReason(error, t('global.errors.reason_unknown'))
      const message = t('send.error_stopping_collaborative_transaction', { reason })
      setCollaborativeFlowError(message)
      toast.error(message)
    },
  })

  // a collaborative send can end (e.g. fail right away) before the taker has ever been observed running
  const takerEndedForCurrentAttempt =
    takerInfo.currentPaymentAttempt !== undefined && takerInfo.__raw !== undefined && !takerRunning
  const takerStartedOrEnded = takerRunning || takerEndedForCurrentAttempt
  const isWaitingCoinjoinStart =
    startCoinjoinMutationIsPending || (startCoinjoinMutationIsSuccess && !takerStartedOrEnded)
  const isWaitingCoinjoinStop = stopCoinjoinMutationIsPending || (stopCoinjoinMutationIsSuccess && takerRunning)

  useRefreshSession({
    enabled: isWaitingCoinjoinStart || isWaitingCoinjoinStop,
    refetchInterval: JAM.WAIT_FOR_UPDATE_SESSION_POLLING_INTERVAL,
    refetchDelay: JAM.WAIT_FOR_UPDATE_SESSION_POLLING_DELAY,
  })

  useRefreshSession({
    enabled: takerRunning,
    refetchInterval: JAM.RUNNING_COINJOIN_POLLING_INTERVAL,
    refetchDelay: JAM.RUNNING_COINJOIN_POLLING_DELAY,
  })

  useEffect(() => {
    if (takerStartedOrEnded && startCoinjoinMutationIsSuccess) {
      startCoinjoinMutationReset()
    }
  }, [takerStartedOrEnded, startCoinjoinMutationIsSuccess, startCoinjoinMutationReset])

  useEffect(() => {
    if (!takerRunning && stopCoinjoinMutationIsSuccess) {
      stopCoinjoinMutationReset()
    }
  }, [takerRunning, stopCoinjoinMutationIsSuccess, stopCoinjoinMutationReset])

  useEffect(() => {
    const abortCtrl = new AbortController()

    fetchIfMissing({ section: 'POLICY', field: 'minimum_makers' })
      .then((result) => {
        if (abortCtrl.signal.aborted) return

        const parsedValue = Number.parseInt(result.value || '', 10)
        if (!Number.isSafeInteger(parsedValue) || parsedValue < 1) {
          return
        }
        setMinimumCollaborators(parsedValue)
      })
      .catch((error: unknown) => {
        if (abortCtrl.signal.aborted) return
        const reason = getErrorReason(error, t('global.errors.reason_unknown'))
        toast.error(t('send.error_loading_min_makers_failed', { reason }))
      })

    return () => abortCtrl.abort()
  }, [fetchIfMissing, t])

  const triggerNonCollaborativeTransaction = useMutation<DirectSendResult, unknown, SendFormValues, unknown>({
    mutationFn: withMutationDelay(
      async (data: SendFormValues) => {
        const body: DirectSendRequest = buildNonCollaborativeSendRequest(data)
        const response = await directSendMutation.mutateAsync({
          path: {
            walletname: walletFileName,
          },
          body,
        })

        return {
          request: body,
          response,
        }
      },
      { throttle: 2_100 },
    ),
    onMutate: () => {
      setNonCollaborativePaymentSuccessInfoAlert(undefined)
      setPaymentOutcomeUnknown(false)
      scrollToPageTop()
    },
    onSuccess: (result: DirectSendResult, data: SendFormValues) => {
      const tx = result.response.txinfo as Required<JmTxInfo>
      const output = tx.outputs.find((output) => output.address === data.destination.address)
      const inputUtxoIds = (tx.inputs || []).flatMap((it) =>
        it?.outpoint !== undefined ? [it.outpoint as UtxoId] : [],
      )

      jmTxStore.getState().add(tx)

      setWaitForUtxosToBeSpent(inputUtxoIds)
      resetForm()
      setNonCollaborativePaymentSuccessInfoAlert({
        variant: 'success',
        title: t('send.alert_direct_payment_success_title'),
        description: t('send.alert_payment_successful', {
          amount: output?.value_sats,
          address: output?.address,
          txid: tx.txid,
        }),
      })
      toast.success(t('send.alert_direct_payment_success_title'))
    },
    onError: (error) => {
      if (isResponseMissing(error)) {
        onPaymentOutcomeUnknown()
        return
      }
      const reason = getErrorReason(error, t('global.errors.reason_unknown'))
      toast.error(t('send.error_sending_direct_payment', { reason }))
    },
  })

  const triggerCollaborativeTransaction = useMutation<CollaborativeSendResult, unknown, SendFormValues, unknown>({
    mutationFn: withMutationDelay(
      async (data: SendFormValues) => {
        const body: DoCoinjoinRequest = buildCollaborativeSendRequest(data)
        const response = await startCoinjoinMutationMutateAsync({
          path: { walletname: walletFileName },
          body,
        })

        return {
          request: body,
          response,
        }
      },
      { throttle: 0 },
    ),
    onMutate: () => {
      setNonCollaborativePaymentSuccessInfoAlert(undefined)
      setPaymentOutcomeUnknown(false)
      scrollToPageTop()
    },
    onSuccess: (_result, data) => {
      setCurrentPaymentAttempt({
        createdAt: Date.now(),
        walletFileName,
        utxosHashHex,
        data,
      })
    },
  })

  // max fees are also missing when they could not be loaded
  const maxFeesConfigMissingMessage = () =>
    feeConfigValidation.loadError === null
      ? t('send.taker_error_message_max_fees_config_missing')
      : t('settings.fees.error_loading_fee_config_failed', {
          reason: getErrorReason(feeConfigValidation.loadError, t('global.errors.reason_unknown')),
        })

  const onPaymentValuesConfirmed = async (data: SendFormValues) => {
    setShowPaymentConfirmDialog(false)
    setSendFromValuesAwaitingConfirmation(undefined)

    if (data.isCoinJoin === true) {
      if (feeConfigValidation.maxFeesConfigMissing) {
        const message = maxFeesConfigMissingMessage()
        toast.error(message)
        throw new Error(message)
      }

      try {
        await triggerCollaborativeTransaction.mutateAsync(data)
      } catch (error: unknown) {
        console.error('Error while sending collaborative transaction', error)
      }
    } else {
      try {
        await triggerNonCollaborativeTransaction.mutateAsync(data)
      } catch (error: unknown) {
        console.error('Error while sending non-collaborative transaction', error)
      }
    }
  }

  const onSubmit: SubmitHandler<SendFormValues> = (data) => {
    if (data.isCoinJoin && feeConfigValidation.maxFeesConfigMissing) {
      toast.error(maxFeesConfigMissingMessage())
      // the fee config cannot be edited without its current values
      if (feeConfigValidation.loadError === null) setShowFeeConfigDialog(true)
      return
    }
    setSendFromValuesAwaitingConfirmation(data)
    setShowPaymentConfirmDialog(true)
  }

  const onTakerOutcomeAcknowledged = () => {
    // keep the values of an attempt that did not spend any coins, so it can easily be retried.
    // an attempt reporting a txid might still have been broadcast: a retry could pay twice
    const hasTxid = !!takerInfo.__raw?.txid
    const canRetry = (takerInfo.status.failed || takerInfo.status.cancelled) && !hasTxid
    const data = canRetry ? takerInfo.currentPaymentAttempt?.data : undefined
    if (data?.amount.isSweep === true) {
      // the utxos pinned for a sweep might have changed in the meantime, so it must be selected again
      const { amount: _sweepAmount, ...dataWithoutAmount } = data
      resetForm(dataWithoutAmount)
    } else {
      resetForm(data)
    }
    clearCurrentPaymentAttempt()
  }

  const onAbortCoinjoinConfirmed = async () => {
    setShowAbortCoinjoinDialog(false)
    try {
      await stopCoinjoinMutationMutateAsync()
    } catch (error: unknown) {
      console.error('Error while stopping collaborative transaction', error)
    }
  }

  // the form only takes the fee config values it starts with
  if (!sessionLoaded || walletInfoIsLoading || feeConfigValidation.isPending) {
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

      <PaymentAbortDialog
        open={showAbortCoinjoinDialog}
        onOpenChange={setShowAbortCoinjoinDialog}
        isConfirming={stopCoinjoinMutationIsPending}
        onConfirm={onAbortCoinjoinConfirmed}
        paymentAttempt={takerInfo.currentPaymentAttempt}
        jars={jars}
      />

      <UtxoSelectionDialog {...utxoSelectionDialog.dialogProps} />
      {sourceJar && sendFromValuesAwaitingConfirmation && (
        <PaymentConfirmDialog
          open={showPaymentConfirmDialog}
          onOpenChange={setShowPaymentConfirmDialog}
          values={sendFromValuesAwaitingConfirmation}
          onConfirm={onPaymentValuesConfirmed}
          meta={{
            feeConfigValues: feeConfigValidation.feeConfigValues,
            availableUtxos: availableUtxosForPayment,
            sourceJar,
            destinationJar,
          }}
          debug={isDeveloperMode}
        />
      )}
      <div className="mx-auto max-w-4xl space-y-3 p-4" ref={pageTopElementRef}>
        <PageTitle title={t('send.title')} subtitle={t('send.subtitle')} />

        {!feeConfigValidation.isLoading &&
          (feeConfigValidation.maxFeesConfigMissing || feeConfigValidation.loadError !== null) && (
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
        {makerRunning === true && (
          <Alert variant="warning">
            <HourglassIcon className="motion-safe:animate-pulse" />
            <AlertDescription>{t('send.text_maker_running')}</AlertDescription>
          </Alert>
        )}
        {schedulerRunning && (
          <Alert variant="warning">
            <HourglassIcon className="motion-safe:animate-pulse" />
            <AlertTitle>{t('send.text_coinjoin_already_running')}</AlertTitle>
          </Alert>
        )}
        {collaborativeFlowError && (
          <Alert variant="destructive">
            <AlertTriangleIcon />
            <AlertTitle>{t('global.error')}</AlertTitle>
            <AlertDescription>{collaborativeFlowError}</AlertDescription>
          </Alert>
        )}
        {paymentOutcomeUnknown && (
          <Alert variant="warning">
            <AlertTriangleIcon />
            <AlertTitle>{t('send.alert_payment_outcome_unknown_title')}</AlertTitle>
            <AlertDescription>
              <p>
                <Trans
                  i18nKey="send.alert_payment_outcome_unknown_description"
                  components={{
                    '1': <Link to={routes.txHistory} className="font-semibold" />,
                  }}
                />
              </p>
            </AlertDescription>
          </Alert>
        )}
        {isWaitingCoinjoinStart && (
          <Alert>
            <Spinner className="motion-reduce:hidden" />
            <AlertTitle>{t('send.alert_collaborative_starting')}</AlertTitle>
          </Alert>
        )}
        {isWaitingCoinjoinStop && (
          <Alert variant="default" className="motion-safe:animate-in blur-in my-2">
            <Spinner className="motion-reduce:hidden" />
            <AlertTitle>{t('send.alert_collaborative_stopping')}</AlertTitle>
          </Alert>
        )}

        {
          /*
           * The taker status reports the outcome of the most recent collaborative send.
           * Once it has ended, the card stays visible until the user acknowledges it.
           * While a new attempt is starting, the card is hidden to avoid briefly showing
           * an "ended" state before the taker is reported as running.
           */
          (takerRunning && !schedulerRunning) ||
          (takerInfo.currentPaymentAttempt !== undefined && !isWaitingCoinjoinStart) ? (
            <TakerStatusCard
              takerInfo={takerInfo}
              jars={jars}
              isAborting={isWaitingCoinjoinStop}
              onAbort={takerRunning && !paymentAttemptEnded ? () => setShowAbortCoinjoinDialog(true) : undefined}
              // the form must not be released before the wallet info reflects the outcome of the attempt
              isDoneDisabled={walletInfoIsFetching}
              onDone={takerRunning && !paymentAttemptEnded ? undefined : onTakerOutcomeAcknowledged}
            />
          ) : null
        }

        {triggerNonCollaborativeTransaction.error && !isResponseMissing(triggerNonCollaborativeTransaction.error) ? (
          <Alert variant="destructive">
            <AlertTriangleIcon />
            <AlertTitle>{t('send.alert_direct_payment_error_title')}</AlertTitle>
            <AlertDescription>
              <p>
                <Trans
                  i18nKey="send.alert_direct_payment_error_description"
                  values={{
                    reason: getErrorReason(triggerNonCollaborativeTransaction.error, t('global.errors.reason_unknown')),
                  }}
                >
                  The exact reason is not entirely clear, only the following is known:
                  <span className="inline font-mono font-semibold">"reason"</span>
                </Trans>
              </p>
              <p>{t('send.alert_direct_payment_error_hint')}</p>
            </AlertDescription>
          </Alert>
        ) : triggerNonCollaborativeTransaction.isPending ? (
          <Alert variant="default" className="motion-safe:animate-in blur-in my-2">
            <Spinner className="motion-reduce:hidden" />
            <AlertTitle>{t('send.alert_direct_payment_pending')}</AlertTitle>
          </Alert>
        ) : (
          <>
            {waitForUtxosToBeSpent.length > 0 && (
              <Alert variant="default" className="motion-safe:animate-in blur-in my-2">
                <Spinner className="motion-reduce:hidden" />
                <AlertTitle>{t('send.alert_waiting_utxos_spent')}</AlertTitle>
              </Alert>
            )}
            {nonCollaborativePaymentSuccessInfoAlert && (
              <Alert variant={nonCollaborativePaymentSuccessInfoAlert.variant}>
                <CheckCircle2Icon />
                <AlertTitle>{nonCollaborativePaymentSuccessInfoAlert.title}</AlertTitle>
                <AlertDescription className="text-wrap slashed-zero">
                  {nonCollaborativePaymentSuccessInfoAlert.description}
                </AlertDescription>
              </Alert>
            )}
          </>
        )}

        <Card
          className={cn('transition-all duration-500', {
            'blur-[2px]':
              takerInfo.currentPaymentAttempt !== undefined || takerRunning || schedulerRunning || makerRunning,
          })}
        >
          <CardContent>
            <SendForm
              key={formId}
              initialValues={formInitialValues}
              onSubmit={onSubmit}
              walletFileName={walletFileName}
              minNumberOfCollaborators={minimumCollaborators}
              feeConfigValues={feeConfigValidation.feeConfigValues}
              jars={jars}
              addressSummary={addressSummary}
              walletBalanceSummary={walletBalanceSummary}
              disabled={
                makerRunning ||
                takerRunning ||
                rescanInfo.rescanning ||
                isWaitingCoinjoinStart ||
                isWaitingCoinjoinStop ||
                utxoSelectionDialog.isSubmitting ||
                triggerNonCollaborativeTransaction.isPending ||
                triggerCollaborativeTransaction.isPending ||
                takerInfo.currentPaymentAttempt !== undefined ||
                waitForUtxosToBeSpent.length > 0
              }
              debug={isDeveloperMode}
              onSourceJarChange={setSourceJarIndex}
              onSourceJarClicked={onOpenUtxoSelector}
              sourceJarLabelButton={(errors) => {
                const errorSolvedByUtxoSelection = errors?.fromJar?.type === ERROR_SOURCE_JAR_NEEDS_MANUAL_COIN_CONTROL
                const animate = utxoSelectionDialog.dialogProps.open === false && errorSolvedByUtxoSelection
                return (
                  <Button
                    type="button"
                    variant="outline"
                    className={animate ? 'motion-safe:animate-shake' : undefined}
                    disabled={utxoSelectionDialog.utxoSelectorDisabled}
                    onClick={onOpenUtxoSelector}
                  >
                    <ListFilterIcon className={animate ? 'motion-safe:animate-bounce' : undefined} />
                    {t('show_utxos.text_select_utxos_tooltip')}
                  </Button>
                )
              }}
            />
          </CardContent>
        </Card>
      </div>
    </>
  )
}
