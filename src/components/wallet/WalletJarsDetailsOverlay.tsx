import type { ComponentProps } from 'react'
import { useTranslation } from 'react-i18next'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useDeveloperMode } from '@/store/jamSettingsStore'
import type { WithRequiredProperty } from '@/types/global'
import PageTitle from '../ui/jam/PageTitle'
import { WalletJarsDetailsContent } from './WalletJarsDetailsContent'

type WalletJarsDetailsOverlayProps = WithRequiredProperty<
  Omit<ComponentProps<typeof Dialog>, 'children'>,
  'open' | 'onOpenChange'
> &
  Pick<ComponentProps<typeof WalletJarsDetailsContent>, 'selectedJarIndex' | 'walletFileName'>

export function WalletJarsDetailsOverlay({
  open,
  onOpenChange,
  selectedJarIndex,
  walletFileName,
  ...dialogProps
}: WalletJarsDetailsOverlayProps) {
  const { t } = useTranslation()
  const { enabled: isDeveloperMode } = useDeveloperMode()

  return (
    <Dialog open={open} onOpenChange={() => onOpenChange(false)} {...dialogProps}>
      <DialogContent className="motion-safe:data-[state=closed]:slide-out-to-bottom motion-safe:data-[state=open]:slide-in-from-bottom flex h-dvh max-h-dvh! max-w-screen! flex-col overflow-hidden rounded-none border-none">
        <DialogHeader className="px-2">
          <DialogTitle className="sr-only flex items-center gap-2">
            <PageTitle title={t('jar_details.title')} />
          </DialogTitle>
        </DialogHeader>

        <div className="flex min-h-0 flex-1 overflow-hidden">
          <WalletJarsDetailsContent
            enabled={open}
            className="flex h-full min-h-0 flex-1 flex-col overflow-scroll p-2 pt-0"
            debug={isDeveloperMode}
            selectedJarIndex={selectedJarIndex}
            walletFileName={walletFileName}
          />
        </div>
      </DialogContent>
    </Dialog>
  )
}
