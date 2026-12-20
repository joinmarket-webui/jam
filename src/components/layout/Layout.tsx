import { useState, useEffect, type ComponentProps } from 'react'
import type { TFunction } from 'i18next'
import { useTranslation } from 'react-i18next'
import { useLocation, useNavigate, type NavigateFunction } from 'react-router-dom'
import { AppFooter } from '@/components/layout/AppFooter'
import { AppNavbar } from '@/components/layout/AppNavbar'
import { Sidebar, SidebarProvider, SidebarTrigger } from '@/components/ui/sidebar'
import { useSidebar } from '@/components/ui/use-sidebar'
import { isDevMode } from '@/constants/debugFeatures'
import { APP_DISPLAY_VERSION } from '@/constants/jam'
import { routes } from '@/constants/routes'
import { useJamSessionInfoContext, useRawJmSession, useRescanStatus } from '@/context/JamSessionInfoContext'
import { useJamWalletInfoContext } from '@/context/JamWalletInfoContext'
import { useJmWebsocketContext } from '@/context/JmWebsocketContext'
import { useCheatsheet } from '@/hooks/useCheatsheet'
import { useQueryJamInfo } from '@/hooks/useQueryJamInfo'
import { useTheme } from '@/hooks/useTheme'
import { type WalletFileName } from '@/lib/utils'
import { LogsOverlay } from '../LogsOverlay'
import { OrderbookOverlay } from '../orderbook/OrderbookOverlay'
import { Cheatsheet } from '../ui/jam/Cheatsheet'
import { Tooltip, TooltipContent, TooltipTrigger } from '../ui/tooltip'
import { AppSidebar } from './AppSidebar'
import { PostLoginOnboardingTour } from './PostLoginOnboardingTour'

const SIDEBAR_SIDE: ComponentProps<typeof Sidebar>['side'] = 'right'
const NAVBAR_TOOLTIP_SIDE: ComponentProps<typeof TooltipContent>['side'] = 'bottom'

type LayoutInnerProps = {
  onLogout: (navigate: NavigateFunction) => Promise<void>
  onLockWallet: (navigate: NavigateFunction, t: TFunction<'translation', undefined>) => Promise<void>
  children: React.ReactNode
}

export function LayoutInner({ onLogout, onLockWallet, children }: LayoutInnerProps) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const location = useLocation()
  const { jmSession } = useRawJmSession()
  const { schedulerInfo } = useJamSessionInfoContext()
  const rescanStatus = useRescanStatus()

  const { backendName, backendVersion } = useQueryJamInfo()

  const { theme, setTheme } = useTheme()
  const toggleTheme = () => setTheme(theme === 'dark' ? 'light' : 'dark')

  const { walletBalanceSummary, walletName, isLoading, isFetching } = useJamWalletInfoContext()

  const sidebarContext = useSidebar()

  const { websocket } = useJmWebsocketContext()

  const cheatsheet = useCheatsheet()
  const [isOrderbookOverlayOpen, setIsOrderbookOverlayOpen] = useState(false)
  const [isLogsOverlayOpen, setIsLogsOverlayOpen] = useState(false)
  const isHomeRoute = location.pathname === routes.home
  const hasBlockingOverlayOpen = cheatsheet.open || isOrderbookOverlayOpen || isLogsOverlayOpen

  // Adds a keyboard shortcut to toggle the logs overlay.
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!(event.key === 'l' && (event.metaKey || event.ctrlKey))) {
        return
      }

      event.preventDefault()
      setIsLogsOverlayOpen((open) => !open)
    }

    const abortCtrl = new AbortController()
    window.addEventListener('keydown', handleKeyDown, { signal: abortCtrl.signal })
    return () => abortCtrl.abort()
  }, [])

  return (
    <div className="bg-brand-shell text-brand-shell-foreground flex min-w-0 flex-1 flex-col transition-colors duration-300">
      <AppNavbar
        theme={theme}
        isLoading={isLoading}
        isReloading={isFetching}
        rescanInfo={rescanStatus.rescanInfo}
        walletName={walletName}
        totalBalance={walletBalanceSummary.calculatedTotalBalanceInSats}
        toggleTheme={toggleTheme}
        onLogout={async () => await onLogout(navigate)}
        onLockWallet={async () => await onLockWallet(navigate, t)}
        sidebarTrigger={
          <Tooltip>
            <TooltipTrigger asChild>
              <SidebarTrigger side={SIDEBAR_SIDE} size="icon" variant="ghost-navbar" />
            </TooltipTrigger>
            <TooltipContent side={NAVBAR_TOOLTIP_SIDE}>
              {sidebarContext.open ? t('navbar.tooltip_text_sidebar_close') : t('navbar.tooltip_text_sidebar_open')}
            </TooltipContent>
          </Tooltip>
        }
        sessionInfo={jmSession}
        schedulerInfo={schedulerInfo}
        sidebarInfo={sidebarContext}
        tooltipSide={NAVBAR_TOOLTIP_SIDE}
        development={isDevMode()}
      />
      <main className="min-w-0 flex-1">{children}</main>
      <AppFooter
        websocketInfo={websocket}
        blockHeight={jmSession?.block_height ?? undefined}
        jamVersion={APP_DISPLAY_VERSION}
        backendVersion={backendVersion}
        backendName={backendName}
        onClickCheatsheet={() => cheatsheet.onOpenChange(true)}
        onClickOrderbook={() => setIsOrderbookOverlayOpen(true)}
        onClickLogs={() => setIsLogsOverlayOpen(true)}
      />

      <Cheatsheet open={cheatsheet.open} onOpenChange={cheatsheet.onOpenChange} />
      <OrderbookOverlay open={isOrderbookOverlayOpen} onOpenChange={setIsOrderbookOverlayOpen} />
      <LogsOverlay open={isLogsOverlayOpen} onOpenChange={setIsLogsOverlayOpen} />
      <PostLoginOnboardingTour enabled={isHomeRoute && !hasBlockingOverlayOpen} />
    </div>
  )
}

type LayoutProps = LayoutInnerProps & {
  walletFileName: WalletFileName
}

export function Layout({ walletFileName: _ignoredOnPurpose, onLogout, onLockWallet, children }: LayoutProps) {
  return (
    <SidebarProvider defaultOpen={false}>
      <LayoutInner onLogout={onLogout} onLockWallet={onLockWallet}>
        {children}
      </LayoutInner>
      <AppSidebar side={SIDEBAR_SIDE} />
    </SidebarProvider>
  )
}
