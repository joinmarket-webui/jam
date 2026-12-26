import { AlertTriangleIcon, HandCoinsIcon, RotateCcwIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { getErrorReason } from '@/lib/errorReason'

interface FeeConfigErrorAlertProps {
  onOpenFeeConfig: () => void
  // the values could not be loaded: they are reported as missing, but must not be edited
  loadError?: unknown
  onRetry?: () => void
  className?: string
}

export const FeeConfigErrorAlert = ({ onOpenFeeConfig, loadError, onRetry, className }: FeeConfigErrorAlertProps) => {
  const { t } = useTranslation()

  return (
    <Alert variant="destructive" className={className}>
      <AlertTriangleIcon />
      <AlertDescription className="flex flex-col gap-2">
        {loadError ? (
          <>
            <div>
              {t('settings.fees.error_loading_fee_config_failed', {
                reason: getErrorReason(loadError, t('global.errors.reason_unknown')),
              })}
            </div>
            {onRetry && (
              <div>
                <Button variant="outline" onClick={onRetry}>
                  <RotateCcwIcon />
                  {t('global.retry')}
                </Button>
              </div>
            )}
          </>
        ) : (
          <>
            <div>{t('send.taker_error_message_max_fees_config_missing')}</div>
            <div>
              <Button variant="outline" onClick={onOpenFeeConfig}>
                <HandCoinsIcon />
                {t('settings.show_fee_config')}
              </Button>
            </div>
          </>
        )}
      </AlertDescription>
    </Alert>
  )
}
