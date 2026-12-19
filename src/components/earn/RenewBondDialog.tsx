import { useMemo, useState } from 'react'
import { yupResolver } from '@hookform/resolvers/yup'
import { gettimelockaddressOptions } from '@joinmarket-webui/joinmarket-api-ts/@tanstack/react-query'
import type { DirectSendResponse } from '@joinmarket-webui/joinmarket-api-ts/jm'
import { useQuery } from '@tanstack/react-query'
import { AlertTriangleIcon, CalendarIcon, RefreshCwIcon } from 'lucide-react'
import { useForm, useWatch } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { JAM_TRY_FREEZE_CREATED_FIDELITY_BOND_OUTPUTS } from '@/constants/jam'
import { useJamWalletInfoContext } from '@/context/JamWalletInfoContext'
import { useApiClient } from '@/hooks/useApiClient'
import type { FidelityBondUtxo } from '@/hooks/useQueryUtxos'
import * as fb from '@/lib/fidelityBondUtils'
import { type WalletFileName, time } from '@/lib/utils'
import { useDeveloperMode } from '@/store/jamSettingsStore'
import { Address } from '../ui/jam/Address'
import { generateLockdateOptions } from './CreateFidelityBondDialog/types'
import {
  RENEW_BOND_FORM_DEFAULT_VALUES,
  createRenewBondFormSchema,
  type RenewBondFormValues,
} from './RenewBondDialog.schema'
import { FidelityBondDialogLayout } from './fidelity-bond/FidelityBondDialogLayout'
import {
  AddressPreview,
  ConfirmationToggle,
  CopyableField,
  FidelityBondAmount,
  InfoCard,
  InlineLoading,
  JarBadge,
  PendingStep,
  StepIntro,
  SuccessHeading,
} from './fidelity-bond/FidelityBondDialogParts'
import { LockdateSelect } from './fidelity-bond/LockdateSelect'
import { WizardStepFooter } from './fidelity-bond/WizardStepFooter'
import { useFidelityBondSweep } from './fidelity-bond/useFidelityBondSweep'

type Step = 'select_date' | 'confirm' | 'sending' | 'success'

const WIZARD_STEPS: Step[] = ['select_date', 'confirm']

interface RenewBondDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  walletFileName: WalletFileName
  utxo: FidelityBondUtxo
}

export function RenewBondDialog({ open, onOpenChange, walletFileName, utxo }: RenewBondDialogProps) {
  const { t, i18n } = useTranslation()
  const client = useApiClient()

  const [step, setStep] = useState<Step>('select_date')
  const [txResult, setTxResult] = useState<DirectSendResponse | undefined>()

  const walletInfo = useJamWalletInfoContext()
  const { enabled: isDeveloperMode } = useDeveloperMode()
  const existingFbLockdates = useMemo(
    () => fb.existingLockdates(walletInfo.fidelityBondSummary.fbOutputs),
    [walletInfo.fidelityBondSummary.fbOutputs],
  )
  const availableLockdates = useMemo(
    () =>
      generateLockdateOptions(isDeveloperMode)
        .map((option) => option.value)
        .filter((lockdate) => !existingFbLockdates.includes(lockdate)),
    [isDeveloperMode, existingFbLockdates],
  )
  const formSchema = useMemo(() => createRenewBondFormSchema(availableLockdates), [availableLockdates])

  const {
    control,
    handleSubmit,
    reset,
    setValue,
    formState: { isSubmitting },
  } = useForm<RenewBondFormValues>({
    mode: 'onChange',
    defaultValues: RENEW_BOND_FORM_DEFAULT_VALUES,
    resolver: yupResolver(formSchema),
  })
  const selectedLockdate = useWatch({ control, name: 'lockdate' })
  const confirmationChecked = useWatch({
    control,
    name: 'confirmationAccepted',
  })

  const { sweep, isLoading, error, setError, sourceJar } = useFidelityBondSweep({
    walletFileName,
    utxo,
    unfreezeErrorKey: 'earn.fidelity_bond.error_unfreezing_utxos',
    sendErrorKey: 'earn.fidelity_bond.renew.error_renewing_fidelity_bond',
  })

  const isSelectedLockdateAvailable = !!selectedLockdate && availableLockdates.includes(selectedLockdate)

  const selectedDateLabel = selectedLockdate ? fb.lockdate.toDateLabel(selectedLockdate) : null
  const selectedDateHumanReadableDuration = (() => {
    if (!selectedLockdate) return null
    const locktime = fb.lockdate.toTimestamp(selectedLockdate)
    return time.humanReadableDuration({
      to: locktime,
      locale: i18n.resolvedLanguage || i18n.language,
    })
  })()

  const timelockAddressQuery = useQuery({
    ...gettimelockaddressOptions({
      client,
      path: {
        walletname: walletFileName,
        lockdate: selectedLockdate || '',
      },
    }),
    enabled: open && !!selectedLockdate && step !== 'select_date',
    staleTime: Infinity,
    retry: false,
  })

  const destinationAddress = timelockAddressQuery.data?.address
  const displayError =
    error ?? (timelockAddressQuery.isError ? t('earn.fidelity_bond.error_loading_address') : undefined)

  const handleReset = () => {
    setStep('select_date')
    reset(RENEW_BOND_FORM_DEFAULT_VALUES)
    setTxResult(undefined)
    setError(undefined)
  }

  const handleOpenChange = (newOpen: boolean) => {
    if (!newOpen) {
      handleReset()
    }
    onOpenChange(newOpen)
  }

  const submitRenewal = handleSubmit(async () => {
    if (!destinationAddress) return

    setStep('sending')

    const txResult = await sweep({
      destination: destinationAddress,
      tryFreezeAfterBroadcast: JAM_TRY_FREEZE_CREATED_FIDELITY_BOND_OUTPUTS,
    })

    setTxResult(txResult)
    if (txResult) {
      setStep('success')
      toast.success(t('earn.fidelity_bond.renew.success_text'))
    } else {
      setStep('confirm')
    }
  })

  const renderFooter = () => {
    switch (step) {
      case 'select_date':
        return (
          <WizardStepFooter
            onCancel={() => handleOpenChange(false)}
            onPrimary={() => setStep('confirm')}
            primaryDisabled={!isSelectedLockdateAvailable}
            primaryLabel={t('global.next')}
          />
        )
      case 'confirm':
        return (
          <WizardStepFooter
            onBack={() => {
              setStep('select_date')
              setValue('confirmationAccepted', false, {
                shouldDirty: false,
                shouldTouch: false,
                shouldValidate: false,
              })
            }}
            onCancel={() => handleOpenChange(false)}
            onPrimary={() => void submitRenewal()}
            primaryDisabled={!confirmationChecked || !destinationAddress}
            isLoading={isLoading || isSubmitting}
            primaryLabel={t('earn.fidelity_bond.renew.text_button_submit')}
          />
        )
      case 'sending':
        return null
      case 'success':
        return <Button onClick={() => handleOpenChange(false)}>{t('global.done')}</Button>
    }
  }

  return (
    <FidelityBondDialogLayout
      open={open}
      onOpenChange={handleOpenChange}
      title={t('earn.fidelity_bond.renew.title')}
      subtitle={t('earn.fidelity_bond.subtitle')}
      currentStep={step === 'sending' || step === 'success' ? undefined : WIZARD_STEPS.indexOf(step)}
      totalSteps={WIZARD_STEPS.length}
      error={displayError}
      footer={renderFooter()}
    >
      {step === 'select_date' && (
        <div className="space-y-6">
          <StepIntro
            icon={CalendarIcon}
            title={t('earn.fidelity_bond.select_date.description')}
            subtitle={t('earn.fidelity_bond.select_date.subtitle')}
          />

          <InfoCard label={t('earn.fidelity_bond.review_inputs.label_amount')}>
            <FidelityBondAmount value={utxo.value} className="text-lg" />
          </InfoCard>

          <LockdateSelect
            id="renew-lockdate"
            value={selectedLockdate ?? ''}
            unavailableValues={existingFbLockdates}
            onChange={(lockdate) =>
              setValue('lockdate', lockdate || undefined, {
                shouldDirty: true,
                shouldTouch: true,
                shouldValidate: true,
              })
            }
          />
        </div>
      )}

      {step === 'confirm' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <InfoCard label={t('earn.fidelity_bond.review_inputs.label_lock_date')}>
              <p className="font-semibold">{selectedDateLabel}</p>
            </InfoCard>
            <InfoCard label={t('earn.fidelity_bond.review_inputs.label_jar')}>
              <JarBadge jarIndex={utxo.mixdepth} name={sourceJar?.name} />
            </InfoCard>
          </div>

          <InfoCard highlight label={t('earn.fidelity_bond.review_inputs.label_amount')}>
            <FidelityBondAmount value={utxo.value} />
          </InfoCard>

          {timelockAddressQuery.isLoading ? (
            <InlineLoading text={t('earn.fidelity_bond.renew.text_loading')} />
          ) : (
            destinationAddress && (
              <AddressPreview
                label={t('earn.fidelity_bond.review_inputs.label_address')}
                address={destinationAddress}
              />
            )
          )}

          <Alert variant="warning">
            <AlertTriangleIcon />
            <AlertTitle>{t('earn.fidelity_bond.renew.confirm_send_modal.title')}</AlertTitle>
            <AlertDescription>
              {t('earn.fidelity_bond.confirm_modal.body', {
                humanReadableDuration: selectedDateHumanReadableDuration || '',
                date: selectedDateLabel || '',
              })}
            </AlertDescription>
          </Alert>

          <ConfirmationToggle
            id="renew-confirmation"
            checked={confirmationChecked}
            onCheckedChange={(checked) =>
              setValue('confirmationAccepted', checked, {
                shouldDirty: true,
                shouldTouch: true,
                shouldValidate: true,
              })
            }
          />
        </div>
      )}

      {step === 'sending' && <PendingStep icon={RefreshCwIcon} title={t('earn.fidelity_bond.renew.text_sending')} />}

      {step === 'success' && (
        <div className="space-y-6">
          <SuccessHeading title={t('earn.fidelity_bond.renew.success_text')} />

          {destinationAddress && (
            <CopyableField
              label={t('earn.fidelity_bond.create_fidelity_bond.label_address')}
              value={destinationAddress}
              copiedMessage={t('global.text_address_copied')}
            >
              <Address
                value={destinationAddress}
                className="motion-safe:animate-in blur-in-10 duration-800"
                copyable={false}
              />
            </CopyableField>
          )}

          {txResult?.txinfo?.txid && (
            <CopyableField
              label={t('earn.fidelity_bond.create_fidelity_bond.label_transaction_id')}
              value={txResult.txinfo.txid}
              copiedMessage={t('earn.fidelity_bond.create_fidelity_bond.text_copy_transaction_id')}
            >
              {txResult.txinfo.txid}
            </CopyableField>
          )}
        </div>
      )}
    </FidelityBondDialogLayout>
  )
}
