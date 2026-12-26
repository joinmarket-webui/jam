import { useState, type ComponentProps, useMemo } from 'react'
import { yupResolver } from '@hookform/resolvers/yup'
import { configsettingMutation } from '@joinmarket-webui/joinmarket-api-ts/@tanstack/react-query'
import { CancelledError, useMutation } from '@tanstack/react-query'
import { AlertTriangleIcon } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { useTranslation, Trans } from 'react-i18next'
import { toast } from 'sonner'
import * as yup from 'yup'
import { DevBadge } from '@/components/dev/DevBadge'
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { JAM_DOCS_URL } from '@/constants/jam'
import { FEE_CONFIG_KEYS, type FeeConfigName } from '@/constants/jm'
import { useApiClient } from '@/hooks/useApiClient'
import { useFeeConfigValidation } from '@/hooks/useFeeConfigValidation'
import { getErrorReason } from '@/lib/errorReason'
import { satsPerVbyteToSatsPerKvbyte, TX_FEE_UNITS } from '@/lib/feeConfig'
import { cn, factorToPercentage, isValidInteger, isValidNumber, percentageToFactorString } from '@/lib/utils'
import type { WalletFileName } from '@/lib/utils'
import { useDeveloperMode } from '@/store/jamSettingsStore'
import type { WithRequiredProperty } from '@/types/global'
import { toTxFeeFormDefaultValues } from '../../send/TxFeeForm.schema'
import { Spinner } from '../../ui/spinner'
import { CollaboratorFeesForm } from './CollaboratorFeesForm'
import { createCollaboratorFeesFormSchema, type CollaboratorFeesFormValues } from './CollaboratorFeesForm.schema'
import { MiningFeesForm } from './MiningFeesForm'
import { createMiningFeesFormSchema, type MiningFeesFormValues } from './MiningFeesForm.schema'

const factorToPercentageOrUndefined = (value: number | undefined) => {
  return value !== undefined ? factorToPercentage(value) : undefined
}

const safePercentageToFactorStringOrUndefined = (value: number | undefined) => {
  return isValidNumber(value) ? percentageToFactorString(value) : undefined
}
const safeIntegerOrUndefined = (value: number | undefined) => {
  return isValidInteger(value) ? value : undefined
}

type FeeConfigDialogProps = WithRequiredProperty<
  Omit<ComponentProps<typeof Dialog>, 'children'>,
  'open' | 'onOpenChange'
> & {
  walletFileName: WalletFileName
  feeConfigValidation: ReturnType<typeof useFeeConfigValidation>
}

export const FeeConfigDialog = ({
  open,
  onOpenChange,
  walletFileName,
  feeConfigValidation,
  ...dialogProps
}: FeeConfigDialogProps) => {
  const { t } = useTranslation()

  const { enabled: isDeveloperMode } = useDeveloperMode()
  const [accordionValue, setAccordionValue] = useState<string[]>([])
  const [enableFormValidation, setEnableFormValidation] = useState(true)
  const [isSubmitting, setIsSubmitting] = useState(false)

  const client = useApiClient()

  const miningFeeFormSchema = useMemo(() => createMiningFeesFormSchema({ t }), [t])

  const miningFeeFormInitialValues: MiningFeesFormValues = useMemo(() => {
    return {
      txFeesFactorInPercent: factorToPercentageOrUndefined(feeConfigValidation.feeConfigValues.txFeeFactor),
      maxSweepFeeChangeInPercent: factorToPercentageOrUndefined(
        feeConfigValidation.feeConfigValues.maxSweepFeeChangeFactor,
      ),
      ...toTxFeeFormDefaultValues(feeConfigValidation.feeConfigValues),
    }
  }, [feeConfigValidation.feeConfigValues])

  // values that could not be loaded must not be overwritten by values entered without knowing them
  const loadFailed = feeConfigValidation.loadError != null

  const miningFeesForm = useForm<MiningFeesFormValues, unknown, MiningFeesFormValues>({
    mode: 'onChange',
    disabled: isSubmitting || feeConfigValidation.isLoading || loadFailed,
    values: miningFeeFormInitialValues,
    resolver: yupResolver(miningFeeFormSchema as yup.AnyObjectSchema),
  })

  const collaboratorFormSchema = useMemo(() => createCollaboratorFeesFormSchema({ t }), [t])

  const collaboratorFeesFormInitialValues: CollaboratorFeesFormValues = useMemo(() => {
    return {
      maxCjFeeAbs: feeConfigValidation.feeConfigValues.maxCjAbsoluteFee,
      maxCjFeeRelInPercent: factorToPercentageOrUndefined(feeConfigValidation.feeConfigValues.maxCjRelativeFee),
    }
  }, [feeConfigValidation.feeConfigValues.maxCjAbsoluteFee, feeConfigValidation.feeConfigValues.maxCjRelativeFee])

  const collaboratorFeesForm = useForm<CollaboratorFeesFormValues, unknown, CollaboratorFeesFormValues>({
    mode: 'onChange',
    disabled: isSubmitting || feeConfigValidation.isLoading || loadFailed,
    values: collaboratorFeesFormInitialValues,
    resolver: yupResolver(collaboratorFormSchema as yup.AnyObjectSchema),
  })

  const setconfigMutation = useMutation(configsettingMutation({ client }))

  const handleSubmit = async () => {
    setIsSubmitting(true)

    try {
      if (enableFormValidation) {
        // Trigger validation on both nested forms before submission
        const collaboratorValid = await collaboratorFeesForm.trigger()
        const miningValid = await miningFeesForm.trigger()

        if (!collaboratorValid || !miningValid) {
          return
        }
      }

      const collaboratorData = collaboratorFeesForm.getValues()
      const miningData = miningFeesForm.getValues()

      const maxCjFeeAbsoluteValue = String(safeIntegerOrUndefined(collaboratorData.maxCjFeeAbs) ?? '')
      const maxCjFeeRelativeValue = safePercentageToFactorStringOrUndefined(collaboratorData.maxCjFeeRelInPercent) ?? ''
      const txFeesBlocksValue = String(safeIntegerOrUndefined(miningData.txFee.txFeeInBlocks) ?? '')

      const txFeesFactorValue = safePercentageToFactorStringOrUndefined(miningData.txFeesFactorInPercent) ?? ''
      const maxSweepFeeChangeValue =
        safePercentageToFactorStringOrUndefined(miningData.maxSweepFeeChangeInPercent) ?? ''

      const txFeesSatsPerKvByteValue =
        miningData.txFee.txFeeInSatsPerVbyte !== undefined && isValidNumber(miningData.txFee.txFeeInSatsPerVbyte)
          ? String(satsPerVbyteToSatsPerKvbyte(miningData.txFee.txFeeInSatsPerVbyte))
          : ''
      const txFeesValue =
        miningData.txFee.txFeeUnit === TX_FEE_UNITS.BLOCKS ? txFeesBlocksValue : txFeesSatsPerKvByteValue

      const configUpdates: { key: FeeConfigName; value: string }[] = [
        { key: 'max_cj_fee_abs', value: maxCjFeeAbsoluteValue },
        { key: 'max_cj_fee_rel', value: maxCjFeeRelativeValue },
        { key: 'tx_fees', value: txFeesValue },
        { key: 'tx_fees_factor', value: txFeesFactorValue },
        { key: 'max_sweep_fee_change', value: maxSweepFeeChangeValue },
      ]

      for (const { key, value } of configUpdates) {
        await setconfigMutation.mutateAsync({
          path: { walletname: walletFileName },
          body: {
            ...FEE_CONFIG_KEYS[key],
            value,
          },
        })
      }

      toast.success(t('settings.fees.success_message'))
      onOpenChange(false)
    } catch (error: unknown) {
      console.error('Failed to update fee settings:', error)
      const reason = getErrorReason(error, t('global.errors.reason_unknown'))
      const errorMessage = t('settings.fees.error_saving_fee_config_failed', { reason })
      toast.error(errorMessage)
    } finally {
      setIsSubmitting(false)
    }

    try {
      await feeConfigValidation.refetchAll()
    } catch (error: unknown) {
      if (error instanceof CancelledError) return
      const reason = getErrorReason(error, t('global.errors.reason_unknown'))
      const errorMessage = t('settings.fees.error_reloading_fee_config_failed', { reason })
      toast.error(errorMessage)
      console.error(errorMessage)
    }
  }

  const handleResetFormValues = async () => {
    collaboratorFeesForm.reset()
    miningFeesForm.reset()
    await collaboratorFeesForm.trigger()
    await miningFeesForm.trigger()
  }

  // the forms outlive the dialog content: discard unsaved edits when the dialog is dismissed
  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      collaboratorFeesForm.reset()
      miningFeesForm.reset()
    }
    onOpenChange(nextOpen)
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange} {...dialogProps}>
      <DialogContent className="max-h-[90dvh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t('settings.fees.title')}</DialogTitle>
          <DialogDescription>
            <Trans i18nKey="settings.fees.description">
              Adjust mining fees and collaborator fees according to your needs. These settings will be reset to default
              values when the wallet is locked or the JoinMarket service restarts. For more information, see the
              documentation on fees.
              <a href={`${JAM_DOCS_URL}/market/fees/`} target="_blank" rel="noopener noreferrer" className="underline">
                see the documentation on fees
              </a>
            </Trans>
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          {isDeveloperMode && (
            <>
              <div className="flex items-center gap-3">
                <Switch
                  id="fee-limit-form-validation-switch"
                  checked={enableFormValidation}
                  onCheckedChange={setEnableFormValidation}
                />
                <Label htmlFor="fee-limit-form-validation-switch" className="flex items-center gap-2">
                  <span className="text-sm font-medium">Enable form validation</span>
                  <DevBadge />
                </Label>
              </div>
              <p className="text-muted-foreground text-sm">
                Ability to reset fee values to test what the UI looks like, when a user does not have these values
                configured.
              </p>
            </>
          )}

          {loadFailed && (
            <Alert variant="destructive">
              <AlertTriangleIcon />
              <AlertDescription className="flex flex-col gap-2">
                <div>
                  {t('settings.fees.error_loading_fee_config_failed', {
                    reason: getErrorReason(feeConfigValidation.loadError, t('global.errors.reason_unknown')),
                  })}
                </div>
                <div>
                  <Button
                    variant="outline"
                    onClick={() => {
                      feeConfigValidation.refetchAll().catch(() => {
                        // a failed retry is reported as load error
                      })
                    }}
                  >
                    {t('global.retry')}
                  </Button>
                </div>
              </AlertDescription>
            </Alert>
          )}

          <Accordion type="multiple" value={accordionValue} onValueChange={setAccordionValue}>
            <AccordionItem value="collaborator-fees">
              <AccordionTrigger
                className={cn({
                  'text-destructive': !collaboratorFeesForm.formState.isValid && !feeConfigValidation.isLoading,
                  'animate-pulse': feeConfigValidation.isLoading,
                })}
              >
                <div className="flex items-center gap-2">
                  {!collaboratorFeesForm.formState.isValid && !feeConfigValidation.isLoading ? (
                    <AlertTriangleIcon />
                  ) : null}
                  {feeConfigValidation.isLoading ? <Spinner className="motion-reduce:hidden" /> : null}
                  {t('settings.fees.title_max_cj_fee_settings')}
                </div>
              </AccordionTrigger>
              <AccordionContent className={cn('space-y-2', 'mx-1' /* add x-spacing for input component focus state*/)}>
                {feeConfigValidation.isLoading ? (
                  <div className="m-2 flex items-center justify-center gap-2">
                    <Spinner className="motion-reduce:hidden" />
                    {t('global.loading')}
                  </div>
                ) : (
                  <CollaboratorFeesForm key={`collaborator-${walletFileName}-${open}`} form={collaboratorFeesForm} />
                )}
              </AccordionContent>
            </AccordionItem>
            <AccordionItem value="mining-fees">
              <AccordionTrigger
                className={cn({
                  'text-destructive': !miningFeesForm.formState.isValid && !feeConfigValidation.isLoading,
                  'animate-pulse': feeConfigValidation.isLoading,
                })}
              >
                <div className="flex items-center gap-2">
                  {!miningFeesForm.formState.isValid && !feeConfigValidation.isLoading ? <AlertTriangleIcon /> : null}
                  {feeConfigValidation.isLoading ? <Spinner className="motion-reduce:hidden" /> : null}
                  {t('settings.fees.title_general_fee_settings')}
                </div>
              </AccordionTrigger>
              <AccordionContent className={cn('space-y-2', 'mx-1' /* add x-spacing for input component focus state*/)}>
                {feeConfigValidation.isLoading ? (
                  <div className="m-2 flex items-center justify-center gap-2">
                    <Spinner className="motion-reduce:hidden" />
                    {t('global.loading')}
                  </div>
                ) : (
                  <MiningFeesForm key={`mining-${walletFileName}-${open}`} form={miningFeesForm} />
                )}
              </AccordionContent>
            </AccordionItem>
          </Accordion>
        </div>

        <DialogFooter
          className={cn({
            'border-t pt-4': accordionValue.length > 0,
          })}
        >
          <Button
            variant="outline"
            onClick={() => handleOpenChange(false)}
            disabled={isSubmitting || feeConfigValidation.isLoading}
          >
            {t('global.cancel')}
          </Button>
          <Button
            variant="outline"
            onClick={() => void handleResetFormValues()}
            disabled={isSubmitting || feeConfigValidation.isLoading || loadFailed}
          >
            {t('settings.fees.text_button_reset')}
          </Button>
          <Button
            onClick={() => void handleSubmit()}
            disabled={isSubmitting || feeConfigValidation.isLoading || loadFailed}
          >
            {isSubmitting ? t('settings.fees.text_button_submitting') : t('settings.fees.text_button_submit')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
