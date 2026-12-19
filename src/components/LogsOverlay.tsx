import type { ComponentProps } from 'react'
import { useTranslation } from 'react-i18next'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import PageTitle from '@/components/ui/jam/PageTitle'
import type { WithRequiredProperty } from '@/types/global'
import { LogsContent } from './LogsContent'

type LogsOverlayProps = WithRequiredProperty<Omit<ComponentProps<typeof Dialog>, 'children'>, 'open' | 'onOpenChange'>

export function LogsOverlay({ open, onOpenChange }: LogsOverlayProps) {
  const { t } = useTranslation()
  return (
    <Dialog open={open} onOpenChange={() => onOpenChange(false)}>
      <DialogContent className="motion-safe:data-[state=closed]:slide-out-to-bottom motion-safe:data-[state=open]:slide-in-from-bottom flex h-dvh max-h-dvh! max-w-screen! flex-col overflow-hidden rounded-none border-none">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <PageTitle title={t('logs.title')} />
          </DialogTitle>
        </DialogHeader>

        <div className="flex min-h-0 flex-1 overflow-hidden">
          <LogsContent enabled={open} className="flex h-full flex-1 flex-col" />
        </div>
      </DialogContent>
    </Dialog>
  )
}
