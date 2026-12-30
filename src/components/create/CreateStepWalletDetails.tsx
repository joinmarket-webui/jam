import type { ComponentProps } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { routes } from '@/constants/routes'
import type { WalletSessionInfo } from '@/context/JamSessionInfoContext'
import { CreateWalletForm } from './CreateWalletForm'
import { OtherWalletActiveAlert } from './OtherWalletActiveAlert'

type CreateStepWalletDetailsProps = ComponentProps<typeof CreateWalletForm> & {
  walletSessionInfo: WalletSessionInfo
}

export const CreateStepWalletDetails = ({ walletSessionInfo, ...createFormProps }: CreateStepWalletDetailsProps) => {
  const { t } = useTranslation()

  return (
    <div className="space-y-2">
      {walletSessionInfo.active === true ? (
        <OtherWalletActiveAlert linkTarget={'login'} walletFileName={walletSessionInfo.walletFileName} />
      ) : (
        <CreateWalletForm {...createFormProps} />
      )}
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
