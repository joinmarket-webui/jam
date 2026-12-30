import type { ComponentProps } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { CreateWalletForm } from '@/components/create/CreateWalletForm'
import { Button } from '@/components/ui/button'
import { routes } from '@/constants/routes'
import type { WalletSessionInfo } from '@/context/JamSessionInfoContext'
import { OtherWalletActiveAlert } from '../create/OtherWalletActiveAlert'
import { RescanActiveAlert } from './RescanActiveAlert'

type ImportStepWalletDetailsProps = ComponentProps<typeof CreateWalletForm> & {
  walletSessionInfo: WalletSessionInfo
  rescanning: boolean
}

export const ImportStepWalletDetails = ({
  walletSessionInfo,
  rescanning,
  ...createFormProps
}: ImportStepWalletDetailsProps) => {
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
      {showForm && <CreateWalletForm {...createFormProps} />}
      <div className="text-center">
        <p className="text-muted-foreground text-sm">
          {t('create_wallet.text_login_hint')}{' '}
          <Button variant="link" asChild>
            <Link to={routes.login} className="font-semibold">
              {t('create_wallet.button_login_link')}
            </Link>
          </Button>
        </p>
      </div>
    </div>
  )
}
