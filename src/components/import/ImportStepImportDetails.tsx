import type { ComponentProps } from 'react'
import { ChevronLeftIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import type { WalletSessionInfo } from '@/context/JamSessionInfoContext'
import { OtherWalletActiveAlert } from '../create/OtherWalletActiveAlert'
import { ImportDetailsForm } from './ImportDetailsForm'
import { RescanActiveAlert } from './RescanActiveAlert'

type ImportStepImportDetailsProps = ComponentProps<typeof ImportDetailsForm> & {
  walletSessionInfo: WalletSessionInfo
  rescanning: boolean
  onBack: () => void
}

export const ImportStepImportDetails = ({
  walletSessionInfo,
  rescanning,
  onBack,
  ...importFormProps
}: ImportStepImportDetailsProps) => {
  const { t } = useTranslation()
  const isSessionActive = walletSessionInfo.active === true
  const isRescanActive = rescanning === true
  const showForm = !isSessionActive && !isRescanActive
  return (
    <div className="space-y-2">
      {isSessionActive && (
        <OtherWalletActiveAlert linkTarget={'login'} walletFileName={walletSessionInfo.walletFileName} />
      )}
      {isRescanActive && <RescanActiveAlert linkTarget={'login'} />}
      {showForm && <ImportDetailsForm {...importFormProps} />}
      <Button variant="ghost" onClick={onBack}>
        <ChevronLeftIcon />
        {t('global.back')}
      </Button>
    </div>
  )
}
