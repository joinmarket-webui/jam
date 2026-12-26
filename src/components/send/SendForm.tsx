import { useCallback, useEffect, useMemo, useRef, useState, type ComponentProps } from 'react'
import { yupResolver } from '@hookform/resolvers/yup'
import { getaddress } from '@joinmarket-webui/joinmarket-api-ts/jm'
import { getAddressInfo, Network } from 'bitcoin-address-validation'
import type { AddressInfo } from 'bitcoin-address-validation'
import { AlertTriangleIcon, BrushCleaningIcon, MilkIcon, ScanQrCodeIcon, XIcon } from 'lucide-react'
import { FormProvider, useForm, useWatch } from 'react-hook-form'
import type { FieldErrors, Resolver, SubmitHandler } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import QrScannerDialog from '@/components/ui/QrScannerDialog'
import { Balance } from '@/components/ui/jam/Balance'
import { MAX_NUM_COLLABORATORS } from '@/constants/jam'
import { JM_MINIMUM_MAKERS_DEFAULT, JM_TAKER_UTXO_AGE } from '@/constants/jm'
import { useDetectNetwork, type AddressSummary, type Jar } from '@/context/JamWalletInfoContext'
import { useApiClient } from '@/hooks/useApiClient'
import { useQueryOrderbook } from '@/hooks/useQueryOrderbook'
import type { BalanceSummary } from '@/lib/balanceSummary'
import { parseBip21Uri, type Bip21ParseResult } from '@/lib/bip21'
import type { JamFeeConfigValues } from '@/lib/feeConfig'
import * as fb from '@/lib/fidelityBondUtils'
import { dustLimitForAddress } from '@/lib/formValidation'
import { cn, delayedPromise, factorToPercentage, type WalletFileName } from '@/lib/utils'
import type { BitcoinAddress, JarIndex } from '@/types/global'
import { DevBadge } from '../dev/DevBadge'
import { buildSweepPreconditionSummary } from '../sweep/preconditions'
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '../ui/accordion'
import { Badge } from '../ui/badge'
import { jarBadgeVariant } from '../ui/badge-variants'
import { Button } from '../ui/button'
import { ButtonGroup } from '../ui/button-group'
import { Card, CardContent, CardHeader } from '../ui/card'
import { Field, FieldDescription, FieldError, FieldLabel } from '../ui/field'
import { Input } from '../ui/input'
import { inputVariants } from '../ui/input-variants'
import { Address } from '../ui/jam/Address'
import { SatSymbol } from '../ui/jam/CurrencySymbol'
import { OrderbookEmptyAlert } from '../ui/jam/OrderbookEmptyAlert'
import { SelectableJar } from '../ui/jam/SelectableJar'
import { SliderWithInput } from '../ui/jam/SliderWithInput'
import { Spinner } from '../ui/spinner'
import { Switch } from '../ui/switch'
import JarSelectorDialog from './JarSelectorDialog'
import { SendCoinjoinPreconditionAlert } from './SendCoinjoinPreconditionAlert'
import {
  createSendFormSchema,
  initialNumberOfCollaborators,
  MAX_SEND_AMOUNT,
  MIN_SEND_AMOUNT,
  toSendFormDefaultValues,
} from './SendForm.schema'
import { TxFeeForm } from './TxFeeForm'
import { estimateMaxCollaboratorFee } from './feeEstimate'
import type { SendFormValues } from './types'

type AddressFromJarSelectorDialog = Omit<ComponentProps<typeof JarSelectorDialog>, 'onConfirm'> & {
  walletFileName: WalletFileName
  onError: (error: unknown) => void
  onConfirm: (jar: JarIndex, address: AddressInfo) => void
}

const responsiveSelectionButtonGroupClass =
  'w-full flex-col gap-2 sm:flex-row sm:items-stretch sm:gap-0 [&>*:not(:first-child)]:rounded-l-lg [&>*:not(:first-child)]:border-l [&>*:not(:last-child)]:rounded-r-lg sm:[&>*:not(:first-child)]:rounded-l-none sm:[&>*:not(:first-child)]:border-l-0 sm:[&>*:not(:last-child)]:rounded-r-none'

const AddressFromJarSelectorDialog = ({
  walletFileName,
  onError,
  onConfirm,
  ...dialogProps
}: AddressFromJarSelectorDialog) => {
  const client = useApiClient()

  return (
    <JarSelectorDialog
      {...dialogProps}
      onConfirm={async (selectedJarIndex) => {
        const result = await delayedPromise(210).then(() =>
          getaddress({
            client,
            path: {
              walletname: walletFileName,
              mixdepth: String(selectedJarIndex),
            },
          }),
        )
        if (result.error) {
          onError(result.error)
        } else if (result.data?.address === undefined) {
          // TODO: i18n? does this ever happen?
          onError(new Error('Missing bitcoin address.'))
        } else {
          const addressInfo = getAddressInfo(result.data.address)
          onConfirm(selectedJarIndex, addressInfo)
        }
      }}
    />
  )
}

// Same "available" definition as `toBalanceSummary`: not frozen and not a
// timelocked fidelity bond. Captured at the moment "Sweep" is clicked so the
// exact utxos can be pinned via `input_utxos`, instead of the backend
// re-deriving "everything unfrozen in the mixdepth" at broadcast time.
const availableUtxosForSweep = (jar: Jar | undefined) =>
  (jar?.utxos ?? []).filter((utxo) => !utxo.frozen && !fb.utxo.isLocked(utxo)).map((utxo) => utxo.utxo)

const FieldPrefixSatSymbol = (
  <SatSymbol
    width={'18px'}
    height={'18px'}
    style={{
      margin: '5px -1px',
    }}
  />
)

interface SendFormProps {
  className?: string
  onSubmit: SubmitHandler<SendFormValues>
  onSourceJarChange?: (jarIndex: JarIndex | undefined) => void
  onSourceJarClicked?: (jarIndex: JarIndex | undefined) => void
  sourceJarLabelButton?: (errors?: FieldErrors<{ fromJar: number }>) => React.ReactElement
  minNumberOfCollaborators?: number
  feeConfigValues: JamFeeConfigValues
  walletFileName: WalletFileName
  jars: Jar[]
  walletBalanceSummary: BalanceSummary
  addressSummary: AddressSummary
  disabled?: boolean
  debug?: boolean
  // e.g. to restore the values of a failed payment attempt
  initialValues?: Partial<SendFormValues>
}

export function SendForm({
  className,
  onSubmit,
  onSourceJarChange,
  onSourceJarClicked,
  sourceJarLabelButton,
  disabled,
  feeConfigValues,
  walletFileName,
  minNumberOfCollaborators = JM_MINIMUM_MAKERS_DEFAULT,
  jars,
  walletBalanceSummary,
  addressSummary,
  debug,
  initialValues,
}: SendFormProps) {
  const { t } = useTranslation()

  const [showAddressFromJarSelectorDialog, setShowAddressFromJarSelectorDialog] = useState(false)
  const [showQrScannerDialog, setShowQrScannerDialog] = useState(false)

  const { network } = useDetectNetwork()

  const schema = useMemo(
    () => createSendFormSchema(jars, addressSummary, minNumberOfCollaborators, network, t),
    [jars, addressSummary, minNumberOfCollaborators, network, t],
  )

  const defaultValues = useMemo<Partial<SendFormValues>>(() => {
    return {
      ...toSendFormDefaultValues({ minNumberOfCollaborators, feeConfigValues }),
      ...initialValues,
    }
  }, [minNumberOfCollaborators, feeConfigValues, initialValues])

  const formMethods = useForm<SendFormValues, unknown, SendFormValues>({
    mode: 'onSubmit',
    //reValidateMode: 'onSubmit',
    disabled,
    defaultValues,
    // force type (see https://github.com/react-hook-form/resolvers/issues/807)
    resolver: yupResolver(schema) as Resolver<SendFormValues, unknown, SendFormValues>,
  })
  const { control, register, handleSubmit, formState, setValue, clearErrors, trigger, getValues } = formMethods
  const { errors, isValid, isSubmitting } = useMemo(
    () => ({
      errors: formState.errors,
      isValid: formState.isValid,
      isSubmitting: formState.isSubmitting,
    }),
    [formState.errors, formState.isValid, formState.isSubmitting],
  )
  const collapsibleFormElementsValid = useMemo(
    () => [errors.numCollaborators, errors.txFee].every((it) => it === undefined),
    [errors.numCollaborators, errors.txFee],
  )

  const values = useWatch({ control })
  const sourceJarIndex: JarIndex | undefined = useWatch({ control, name: 'source.fromJar' })
  const destinationAddress: BitcoinAddress | undefined = useWatch({ control, name: 'destination.address' })
  const destinationJarIndex: JarIndex | undefined = useWatch({ control, name: 'destination.fromJar' })
  const isSweep = useWatch({ control, name: 'amount.isSweep' })
  const isCoinJoin = useWatch({ control, name: 'isCoinJoin' })
  const collaboratorCount = useWatch({ control, name: 'numCollaborators' })

  const {
    hasOrders,
    queryResult: {
      isLoading: orderbookCheckIsLoading,
      isFetching: orderbookCheckIsFetching,
      isError: orderbookCheckIsError,
      refetch: orderbookRefetch,
    },
  } = useQueryOrderbook()

  const destinationAddressInfo = useMemo(() => {
    try {
      return destinationAddress ? getAddressInfo(destinationAddress) : undefined
    } catch (_ignoredOnPurpose) {
      return undefined
    }
  }, [destinationAddress])

  const minSendAmount = useMemo(
    () => (destinationAddress !== undefined ? dustLimitForAddress(destinationAddress) : undefined) ?? MIN_SEND_AMOUNT,
    [destinationAddress],
  )

  useEffect(() => {
    if ((destinationAddress ?? '').trim() === '' && errors.destination?.address !== undefined) {
      clearErrors('destination.address')
    }
  }, [destinationAddress, errors.destination?.address, clearErrors])

  useEffect(() => {
    // the minimum amount depends on the destination address type
    if (formState.isSubmitted) {
      void trigger('amount.amount')
    }
  }, [destinationAddress, trigger, formState.isSubmitted])

  const sourceJar = useMemo(() => {
    if (sourceJarIndex === undefined) return
    return jars.find((it) => it.jarIndex === sourceJarIndex)
  }, [jars, sourceJarIndex])

  useEffect(() => {
    onSourceJarChange?.(sourceJarIndex)
  }, [onSourceJarChange, sourceJarIndex])

  // A sweep pins the utxos that were spendable when "Sweep" was clicked. If they change while the
  // form is editable, e.g. after (un)freezing utxos in the utxo selection dialog, end the sweep and
  // let the user sweep again or enter an amount, instead of silently changing what is sent.
  useEffect(() => {
    if (disabled || isSweep !== true) return

    const sweepUtxos = availableUtxosForSweep(sourceJar)
    const currentSweepUtxos = getValues('amount.sweepUtxos') ?? []
    const isUnchanged =
      sweepUtxos.length === currentSweepUtxos.length && sweepUtxos.every((it) => currentSweepUtxos.includes(it))
    if (isUnchanged) return

    setValue('amount.isSweep', false, { shouldValidate: true })
    setValue('amount.sweepAmount', undefined, { shouldValidate: true })
    setValue('amount.sweepUtxos', undefined, { shouldValidate: true })
  }, [disabled, isSweep, sourceJar, getValues, setValue])

  useEffect(() => {
    if (!formState.dirtyFields.source?.fromJar) {
      return
    }

    console.debug(
      'Validating `source.fromJar` as wallet balance summary changed (e.g. frozen/unfrozen utxos, new transaction, etc.)',
    )
    void trigger('source.fromJar')
  }, [walletBalanceSummary, trigger, formState.dirtyFields.source?.fromJar])

  const destinationJar = useMemo(() => {
    if (destinationJarIndex === undefined) return
    return jars.find((it) => it.jarIndex === destinationJarIndex)
  }, [jars, destinationJarIndex])

  const coinjoinPreconditionSummary = useMemo(() => {
    if (!sourceJar) return undefined
    return buildSweepPreconditionSummary(sourceJar.utxos, {
      minConfirmations: JM_TAKER_UTXO_AGE,
    })
  }, [sourceJar])

  const hasCoinjoinPreconditionWarning = isCoinJoin && coinjoinPreconditionSummary?.isFulfilled === false

  const amountForFeeEstimate = useMemo(() => {
    if (values.amount?.isSweep === true) {
      return sourceJar?.balanceSummary.calculatedAvailableBalanceInSats
    }
    return values.amount?.amount
  }, [sourceJar, values.amount?.amount, values.amount?.isSweep])

  const estimatedMaxCollaboratorFee = useMemo(() => {
    if (!isCoinJoin || values.numCollaborators === undefined || amountForFeeEstimate === undefined) {
      return undefined
    }

    try {
      return estimateMaxCollaboratorFee(feeConfigValues, amountForFeeEstimate, values.numCollaborators)
    } catch (_ignoredOnPurpose) {
      return undefined
    }
  }, [amountForFeeEstimate, feeConfigValues, isCoinJoin, values.numCollaborators])

  const doOnSubmit = handleSubmit(onSubmit)

  // amount applied from the last BIP21 URI, used to avoid pairing it with the address of another URI
  const amountFromBip21UriRef = useRef<number | undefined>(undefined)

  const applyBip21Result = useCallback(
    (result: Bip21ParseResult) => {
      setValue('destination.address', result.address, { shouldValidate: true })
      setValue('destination.fromJar', undefined, { shouldValidate: true })
      if (result.amount !== undefined) {
        setValue('amount.amount', result.amount, { shouldValidate: true })
        setValue('amount.isSweep', false, { shouldValidate: true })
        amountFromBip21UriRef.current = result.amount
      } else {
        // keep amounts entered by the user, but drop an amount that was applied from a previous URI
        const currentAmount = getValues('amount.amount')
        if (amountFromBip21UriRef.current !== undefined && Number(currentAmount) === amountFromBip21UriRef.current) {
          setValue('amount.amount', undefined, { shouldValidate: true })
        }
        amountFromBip21UriRef.current = undefined
      }
    },
    [setValue, getValues],
  )

  const handleAddressPaste = useCallback(
    (event: React.ClipboardEvent<HTMLInputElement>) => {
      const pasted = event.clipboardData.getData('text') ?? ''
      const parsed = parseBip21Uri(pasted)
      if (!parsed) return

      event.preventDefault()
      applyBip21Result(parsed)
      if (parsed.fromUri) {
        toast.success(t('send.qr_scan_bip21_applied'))
      }
    },
    [applyBip21Result, t],
  )

  const destinationAddressRegistration = register('destination.address', {
    required: destinationJar === undefined,
    disabled,
  })

  return (
    <>
      <AddressFromJarSelectorDialog
        open={showAddressFromJarSelectorDialog}
        onOpenChange={setShowAddressFromJarSelectorDialog}
        title={t('send.title_jar_selector')}
        walletFileName={walletFileName}
        jars={jars}
        disabledJars={sourceJar === undefined ? [] : [sourceJar]}
        walletBalanceSummary={walletBalanceSummary}
        onError={(_ignoredOnPurpose) => {
          toast.error(t('global.errors.error_loading_address_failed'))
          setValue('destination.address', '', { shouldValidate: true })
          setValue('destination.fromJar', undefined, { shouldValidate: true })
        }}
        onConfirm={(jarIndex, addressInfo) => {
          setValue('destination.address', addressInfo.address, { shouldValidate: true })
          setValue('destination.fromJar', jarIndex, { shouldValidate: true })

          setShowAddressFromJarSelectorDialog(false)
        }}
      />
      <QrScannerDialog open={showQrScannerDialog} onOpenChange={setShowQrScannerDialog} onScan={applyBip21Result} />

      <FormProvider {...formMethods}>
        <form onSubmit={(event) => void doOnSubmit(event)} className={cn('flex flex-col gap-4', className)} noValidate>
          <div className="space-y-4">
            <Field className="space-y-4" data-invalid={errors.source?.fromJar !== undefined}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <FieldLabel>{t('send.label_source_jar')}</FieldLabel>
                {sourceJarLabelButton?.(errors.source)}
              </div>
              <div className="flex flex-1 flex-row flex-wrap items-start justify-around gap-8">
                {jars.map((jar, index) => {
                  const noFunds =
                    jar.balanceSummary.calculatedAvailableBalanceInSats <= 0 &&
                    jar.balanceSummary.calculatedAvailableFrozenBalanceInSats <= 0

                  const isSelected = sourceJarIndex === jar.jarIndex

                  return (
                    <SelectableJar
                      key={index}
                      name={jar.name}
                      color={jar.color}
                      totalBalance={jar.balanceSummary.calculatedTotalBalanceInSats}
                      availableBalance={jar.balanceSummary.calculatedAvailableBalanceInSats}
                      frozenOrLockedBalance={jar.balanceSummary.calculatedFrozenOrLockedBalanceInSats}
                      totalWalletBalance={walletBalanceSummary.calculatedTotalBalanceInSats}
                      isSelected={isSelected}
                      onClick={() => {
                        if (isSelected) {
                          onSourceJarClicked?.(sourceJarIndex)
                        }
                      }}
                      onSelect={() => {
                        setValue('source.fromJar', jar.jarIndex, {
                          shouldValidate: true,
                          shouldDirty: true,
                          shouldTouch: true,
                        })

                        if (isSweep === true) {
                          setValue('amount.isSweep', false, { shouldValidate: true })
                          setValue('amount.sweepAmount', undefined, { shouldValidate: true })
                          setValue('amount.sweepUtxos', undefined, { shouldValidate: true })
                          setValue('amount.amount', undefined, { shouldValidate: true })
                        }
                        if (destinationJarIndex === jar.jarIndex) {
                          setValue('destination.address', '', { shouldValidate: true })
                          setValue('destination.fromJar', undefined, { shouldValidate: true })
                        } else if (destinationAddress) {
                          void trigger('destination.address')
                        }
                      }}
                      disabled={disabled || noFunds}
                    />
                  )
                })}
              </div>
              {errors.source?.fromJar?.message ? <FieldError>{errors.source?.fromJar.message}</FieldError> : null}
            </Field>
            {hasCoinjoinPreconditionWarning && coinjoinPreconditionSummary && (
              <SendCoinjoinPreconditionAlert summary={coinjoinPreconditionSummary} />
            )}
            {!disabled && isCoinJoin && !orderbookCheckIsLoading && !orderbookCheckIsError && !hasOrders && (
              <OrderbookEmptyAlert isChecking={orderbookCheckIsFetching} onCheckClick={orderbookRefetch} />
            )}
          </div>

          <div className="space-y-2">
            <Field data-invalid={errors.destination !== undefined}>
              <FieldLabel htmlFor="send-destination">
                {t('send.label_recipient')}
                {destinationAddressInfo?.network && destinationAddressInfo.network !== Network.mainnet && (
                  <Badge variant="outline">{destinationAddressInfo.network}</Badge>
                )}
              </FieldLabel>
              <ButtonGroup
                className={cn('w-full', {
                  hidden: destinationJar !== undefined,
                })}
              >
                <Input
                  id="send-destination"
                  {...destinationAddressRegistration}
                  type="text"
                  className="font-mono"
                  placeholder={t('send.placeholder_recipient')}
                  onPaste={handleAddressPaste}
                  onChange={(event) => {
                    if (event.currentTarget.value === '') {
                      setValue('destination.address', '', { shouldDirty: true })
                      sendFormMethods.clearErrors('destination.address')
                    } else {
                      void destinationAddressRegistration.onChange(event)
                    }
                  }}
                  autoComplete="off"
                  spellCheck={false}
                />

                <Button
                  id="show-qr-scanner-trigger"
                  type="button"
                  variant="outline"
                  size="lg"
                  className="shrink-0"
                  disabled={disabled}
                  onClick={() => setShowQrScannerDialog(true)}
                >
                  <ScanQrCodeIcon />
                  <span className="sr-only">{t('send.qr_scan_title')}</span>
                </Button>
                <Button
                  id="show-address-from-jar-selector-trigger"
                  type="button"
                  variant="outline"
                  size="lg"
                  className="shrink-0"
                  disabled={disabled}
                  onClick={() => setShowAddressFromJarSelectorDialog(true)}
                >
                  <MilkIcon />
                  <span className="sr-only">{t('send.button_choose_jar')}</span>
                </Button>
              </ButtonGroup>
              <ButtonGroup
                className={cn(responsiveSelectionButtonGroupClass, {
                  hidden: destinationJar === undefined,
                })}
              >
                {destinationJar === undefined || !values.destination?.address ? undefined : (
                  <>
                    <div
                      id="send-destination-address-from-jar"
                      className={cn(
                        inputVariants(),
                        'flex min-h-10 min-w-0 flex-col items-start justify-center gap-1 sm:flex-row sm:items-center sm:justify-between sm:gap-2',
                        'bg-input/50 dark:bg-input/80 h-auto',
                      )}
                    >
                      <Address value={values.destination.address} copyable={true} className="text-xs sm:text-sm" />
                      <Badge className="shrink-0 text-sm" variant={jarBadgeVariant(destinationJar.jarIndex)}>
                        {destinationJar.name} <span className="text-xs">#{destinationJar.jarIndex}</span>
                      </Badge>
                    </div>

                    <Button
                      id="clear-address-from-jar-selector-trigger"
                      type="button"
                      variant="outline"
                      size="lg"
                      className="w-auto"
                      disabled={disabled}
                      onClick={() => {
                        setValue('destination.address', '', { shouldValidate: true })
                        setValue('destination.fromJar', undefined, { shouldValidate: true })
                      }}
                    >
                      <XIcon /> {t('global.clear')}
                    </Button>
                  </>
                )}
              </ButtonGroup>

              {errors.destination?.address?.message ? (
                <FieldError>{errors.destination.address.message}</FieldError>
              ) : null}
              {errors.destination?.fromJar?.message ? (
                <FieldError>{errors.destination.fromJar.message}</FieldError>
              ) : null}
            </Field>
          </div>

          <div className="space-y-2">
            <Field data-invalid={errors.amount !== undefined}>
              <FieldLabel htmlFor="send-amount">{t('send.label_amount_input')}</FieldLabel>

              <ButtonGroup
                className={cn('relative w-full', {
                  hidden: isSweep === true,
                })}
              >
                <Input
                  id="send-amount"
                  {...register('amount.amount', {
                    required: false,
                    disabled,
                  })}
                  min={minSendAmount}
                  max={MAX_SEND_AMOUNT}
                  type="number"
                  className="pl-9"
                  placeholder={t('send.placeholder_amount_input')}
                />
                <div className="absolute top-1/2 left-0 flex -translate-y-1/2 items-center px-3">
                  {FieldPrefixSatSymbol}
                </div>
                <Button
                  id="btn-sweep-trigger"
                  type="button"
                  variant="outline"
                  size="lg"
                  className="shrink-0"
                  disabled={
                    disabled ||
                    sourceJar === undefined ||
                    sourceJar.balanceSummary.calculatedAvailableBalanceInSats <= 0 ||
                    isSweep === true
                  }
                  onClick={() => {
                    setValue('amount.isSweep', true, { shouldValidate: true })
                    setValue('amount.sweepAmount', sourceJar?.balanceSummary.calculatedAvailableBalanceInSats, {
                      shouldValidate: true,
                    })
                    setValue('amount.sweepUtxos', availableUtxosForSweep(sourceJar), { shouldValidate: true })
                    setValue('amount.amount', undefined, { shouldValidate: true })
                  }}
                >
                  <BrushCleaningIcon /> {t('send.button_sweep')}
                </Button>
              </ButtonGroup>

              <ButtonGroup
                className={cn(responsiveSelectionButtonGroupClass, {
                  hidden: isSweep !== true,
                })}
              >
                <div
                  id="send-amount-sweep-from-jar"
                  className={cn(
                    inputVariants(),
                    'flex min-h-10 min-w-0 flex-col items-start justify-center gap-1 sm:flex-row sm:items-center sm:justify-between sm:gap-2',
                    'bg-input/50 dark:bg-input/80 h-auto',
                  )}
                  aria-disabled
                >
                  {values.amount?.sweepAmount !== undefined && (
                    <Balance valueString={values.amount.sweepAmount.toFixed(0)} />
                  )}

                  <Badge className="shrink-0 text-sm" variant={jarBadgeVariant(sourceJar?.jarIndex)}>
                    {sourceJar?.name} <span className="text-xs">#{sourceJar?.jarIndex}</span>
                  </Badge>
                </div>

                <Button
                  id="btn-sweep-clear-trigger"
                  type="button"
                  variant="outline"
                  size="lg"
                  className="w-auto"
                  disabled={disabled || isSweep !== true}
                  onClick={() => {
                    setValue('amount.isSweep', false, { shouldValidate: true })
                    setValue('amount.sweepAmount', undefined, { shouldValidate: true })
                    setValue('amount.sweepUtxos', undefined, { shouldValidate: true })
                    setValue('amount.amount', undefined, { shouldValidate: true })
                  }}
                >
                  <XIcon /> {t('send.button_clear_sweep')}
                </Button>
              </ButtonGroup>
              {errors.amount?.amount?.message ? <FieldError>{errors.amount.amount.message}</FieldError> : null}
              {errors.amount?.sweepAmount?.message ? (
                <FieldError>{errors.amount.sweepAmount.message}</FieldError>
              ) : null}
              {errors.amount?.sweepUtxos?.message ? <FieldError>{errors.amount.sweepUtxos.message}</FieldError> : null}
              {errors.amount?.isSweep?.message ? <FieldError>{errors.amount.isSweep.message}</FieldError> : null}
            </Field>
          </div>

          <Accordion type="single" collapsible>
            <AccordionItem value="options">
              <AccordionTrigger
                className={cn({
                  'text-destructive': !collapsibleFormElementsValid,
                })}
              >
                <div className="flex items-center gap-2">
                  {!collapsibleFormElementsValid ? <AlertTriangleIcon /> : null}
                  {t('send.sending_options')}
                </div>
              </AccordionTrigger>

              <AccordionContent
                className={cn('flex flex-col gap-6 py-2', 'mx-1' /* add x-spacing for input component focus state*/)}
              >
                <Field orientation="horizontal" className="gap-4" data-invalid={errors.isCoinJoin !== undefined}>
                  <Switch
                    id="switch-is-collaborative-transaction"
                    checked={isCoinJoin}
                    onCheckedChange={(checked) => {
                      setValue('isCoinJoin', checked, {
                        shouldValidate: true,
                        shouldDirty: true,
                        shouldTouch: true,
                      })
                      setValue(
                        'numCollaborators',
                        checked
                          ? (collaboratorCount ?? initialNumberOfCollaborators(minNumberOfCollaborators))
                          : undefined,
                        {
                          shouldValidate: true,
                          shouldDirty: true,
                          shouldTouch: true,
                        },
                      )
                    }}
                    disabled={disabled}
                  />
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex flex-col items-start gap-0">
                      <FieldLabel htmlFor="switch-is-collaborative-transaction">{t('send.toggle_coinjoin')}</FieldLabel>
                      <FieldDescription>{t('send.toggle_coinjoin_subtitle')}</FieldDescription>
                    </div>
                  </div>
                </Field>

                {isCoinJoin && (
                  <div className="space-y-2">
                    <Field className="gap-4" data-invalid={errors.numCollaborators !== undefined}>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex flex-col items-start gap-0">
                          <FieldLabel htmlFor="send-num-collaborators">
                            {t('send.label_num_collaborators', {
                              numCollaborators: values.numCollaborators ?? '?',
                            })}
                          </FieldLabel>
                          <FieldDescription className="text-xs">
                            {t('send.description_num_collaborators')}
                          </FieldDescription>
                        </div>
                        <span className="text-foreground">{values.numCollaborators}</span>
                      </div>
                      <SliderWithInput
                        id="send-num-collaborators"
                        min={minNumberOfCollaborators}
                        max={MAX_NUM_COLLABORATORS}
                        value={values.numCollaborators === undefined ? undefined : [values.numCollaborators]}
                        onValueChange={(values: number[]) => setValue('numCollaborators', values[0])}
                        disabled={disabled}
                      />
                      {errors.numCollaborators?.message ? (
                        <FieldError>{errors.numCollaborators.message}</FieldError>
                      ) : null}
                    </Field>
                    {estimatedMaxCollaboratorFee && (
                      <div className="text-muted-foreground inline-flex items-center">
                        <span>{t('send.fee_breakdown.title', { maxCollaboratorFee: '≤' })}</span>
                        <Balance
                          className="text-foreground font-semibold"
                          valueString={String(estimatedMaxCollaboratorFee.maxFee)}
                        />

                        <span className="ml-0.75">
                          ({factorToPercentage(estimatedMaxCollaboratorFee.fractionOfAmount, 2)}%)
                        </span>
                      </div>
                    )}
                  </div>
                )}
                <TxFeeForm />
              </AccordionContent>
            </AccordionItem>
          </Accordion>

          <Button
            type="submit"
            variant={
              disabled
                ? 'outline'
                : !isCoinJoin
                  ? 'destructive'
                  : hasCoinjoinPreconditionWarning
                    ? 'secondary'
                    : undefined
            }
            disabled={disabled || isSubmitting}
            className="w-full"
            size="xxl"
          >
            {isSubmitting ? (
              <>
                <Spinner className="motion-reduce:hidden" />
                {t('send.text_sending')}
              </>
            ) : (
              <>
                {!isCoinJoin ? (
                  <>{t('send.button_send_without_improved_privacy')}</>
                ) : hasCoinjoinPreconditionWarning ? (
                  <>{t('send.button_send_despite_warning')}</>
                ) : (
                  <>{t('send.button_send')}</>
                )}
              </>
            )}
          </Button>

          {debug && (
            <Card className="mt-8">
              <CardHeader className="grid">
                <DevBadge className="justify-self-end" />
              </CardHeader>
              <CardContent className="flex flex-col gap-2">
                <div className="overflow-scroll">
                  <code className="text-destructive">isValid:</code>
                  <pre className="text-xs">{JSON.stringify(isValid, null, 2)}</pre>
                </div>
                <div className="overflow-scroll">
                  <code className="text-destructive">values:</code>
                  <pre className="text-xs">{JSON.stringify(values, null, 2)}</pre>
                </div>
                <div className="overflow-scroll">
                  <code className="text-destructive">errors:</code>
                  <pre className="text-xs">{JSON.stringify(errors.source?.message, null, 2)}</pre>
                  <pre className="text-xs">{JSON.stringify(errors.source?.fromJar?.message, null, 2)}</pre>

                  <pre className="text-xs">{JSON.stringify(errors.destination?.message, null, 2)}</pre>
                  <pre className="text-xs">{JSON.stringify(errors.destination?.address?.message, null, 2)}</pre>
                  <pre className="text-xs">{JSON.stringify(errors.destination?.fromJar?.message, null, 2)}</pre>

                  <pre className="text-xs">{JSON.stringify(errors.amount?.message, null, 2)}</pre>
                  <pre className="text-xs">{JSON.stringify(errors.amount?.amount?.message, null, 2)}</pre>
                  <pre className="text-xs">{JSON.stringify(errors.amount?.isSweep?.message, null, 2)}</pre>
                </div>
                <div className="overflow-scroll">
                  <code className="text-destructive">schema:</code>
                  <pre className="text-xs">{JSON.stringify(schema, null, 2)}</pre>
                </div>
              </CardContent>
            </Card>
          )}
        </form>
      </FormProvider>
    </>
  )
}
