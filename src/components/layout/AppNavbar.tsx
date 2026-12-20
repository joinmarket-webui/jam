import type { ComponentProps } from 'react'
import type { SessionResponse } from '@joinmarket-webui/joinmarket-api-ts/jm'
import { useMutation } from '@tanstack/react-query'
import type { TFunction } from 'i18next'
import { LockKeyholeIcon, LogOutIcon, PackageSearchIcon, SettingsIcon, ShuffleIcon, WalletIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, type NavigateFunction } from 'react-router-dom'
import { DevBadge } from '@/components/dev/DevBadge'
import { Button } from '@/components/ui/button'
import { Balance } from '@/components/ui/jam/Balance'
import { ThemeToggleButton } from '@/components/ui/jam/ThemeToggleButton'
import { Skeleton } from '@/components/ui/skeleton'
import type { SidebarContextProps } from '@/components/ui/use-sidebar'
import { routes } from '@/constants/routes'
import type { RescanInfo, SchedulerInfo } from '@/context/JamSessionInfoContext'
import { cn, shortenStringMiddle } from '@/lib/utils'
import type { AmountSats } from '@/types/global'
import { WithActivityIndicator } from '../ui/jam/ActivityIndicator'
import { Spinner } from '../ui/spinner'
import { Tooltip, TooltipContent, TooltipTrigger } from '../ui/tooltip'

type WalletPreviewProps = {
  isLoading?: boolean
  isReloading?: boolean
  walletName: string | null
  totalBalance: AmountSats
  rescanInfo?: RescanInfo
  development?: boolean
}

const WalletPreview = ({
  walletName,
  totalBalance,
  isLoading = false,
  isReloading = false,
  rescanInfo,
  development = false,
}: WalletPreviewProps) => {
  const { t } = useTranslation()
  const walletNameTitle = shortenStringMiddle(walletName ?? '...', 12)

  return (
    <div className="flex min-w-0 flex-1 items-center">
      <Link to={routes.home} className="flex min-w-0 items-center gap-2" data-tour-id="wallet-preview">
        <div className="flex h-8 w-8 items-center">
          {isLoading || isReloading ? (
            <Spinner className="text-muted-foreground size-6 motion-reduce:hidden" strokeWidth={3} />
          ) : (
            <WalletIcon strokeWidth={1} />
          )}
        </div>
        <div className="flex min-w-0 flex-col gap-0.25 leading-none">
          <div className="flex items-center gap-2">
            <div
              className="font-semibold tracking-tight"
              title={walletName && walletName.length !== walletNameTitle.length ? walletName : undefined}
            >
              {walletNameTitle}
            </div>
            {development && <DevBadge />}
          </div>
          <div className="flex min-h-5 min-w-0 items-center sm:min-w-[150px]">
            {rescanInfo?.rescanning === true ? (
              <div className="cursor-wait motion-safe:animate-pulse">
                {rescanInfo.progressInPercentage === undefined
                  ? t('navbar.text_rescan_in_progress')
                  : t('navbar.text_rescan_in_progress_with_progress', {
                      progress: rescanInfo.progressInPercentage,
                    })}
              </div>
            ) : (
              <>
                {isLoading ? (
                  <Skeleton className="bg-brand-nav-foreground/25 h-4 w-full" />
                ) : (
                  <Balance valueString={String(totalBalance)} />
                )}
              </>
            )}
          </div>
        </div>
      </Link>
    </div>
  )
}

type SessionInfo = Pick<SessionResponse, 'maker_running' | 'coinjoin_in_process'>
type SidebarInfo = Pick<SidebarContextProps, 'isMobile' | 'open' | 'openMobile'>

type AppNavbarProps = WalletPreviewProps & {
  theme: string
  toggleTheme: () => void
  onLogout: (navigate: NavigateFunction) => Promise<void>
  onLockWallet: (navigate: NavigateFunction, t: TFunction<'translation', undefined>) => Promise<void>
  sidebarTrigger?: React.ReactNode
  sessionInfo?: SessionInfo
  schedulerInfo?: SchedulerInfo
  sidebarInfo?: SidebarInfo
  rescanInfo?: RescanInfo
  tooltipSide?: ComponentProps<typeof TooltipContent>['side']
}

export function AppNavbar({
  isLoading = false,
  isReloading = false,
  walletName,
  totalBalance,
  theme,
  toggleTheme,
  onLogout,
  onLockWallet,
  sidebarTrigger,
  sessionInfo,
  schedulerInfo,
  sidebarInfo,
  rescanInfo,
  tooltipSide,
  development,
}: AppNavbarProps) {
  const { t } = useTranslation()
  const navigate = useNavigate()

  const isSidebarOpen =
    sidebarInfo === undefined ? false : sidebarInfo.isMobile ? sidebarInfo.openMobile : sidebarInfo.open

  const makerRunning = sessionInfo?.maker_running === true
  const schedulerRunning = schedulerInfo?.running === true
  const singleCoinJoinRunning = sessionInfo?.coinjoin_in_process === true && !schedulerRunning

  // While a maker/taker/rescan is in progress the wallet cannot be locked, so
  // only offer "logout"; otherwise offer "lock wallet".
  const serviceRunning = makerRunning || sessionInfo?.coinjoin_in_process === true || rescanInfo?.rescanning === true

  const joiningRoute = (() => {
    if (schedulerRunning) return routes.sweep
    if (singleCoinJoinRunning) return routes.send
    if (makerRunning) return routes.earn

    return undefined
  })()

  const rescanningRoute = rescanInfo?.rescanning !== true ? undefined : routes.rescan

  const lockWalletMutation = useMutation({
    mutationFn: async ({ navigate, t }: { navigate: NavigateFunction; t: TFunction<'translation', undefined> }) => {
      return await onLockWallet(navigate, t)
    },
    retry: false,
  })

  const logoutMutation = useMutation({
    mutationFn: async ({ navigate }: { navigate: NavigateFunction }) => {
      return await onLogout(navigate)
    },
    retry: false,
  })

  return (
    <header className="bg-brand-nav text-brand-nav-foreground flex items-center justify-between px-4 py-2 transition-colors duration-300">
      <WalletPreview
        isLoading={isLoading}
        isReloading={isReloading}
        walletName={walletName}
        totalBalance={totalBalance}
        rescanInfo={rescanInfo}
        development={development}
      />
      <div
        className={cn(
          'text-brand-nav-foreground/80 hidden min-w-0 flex-1 items-center justify-center text-sm font-semibold md:gap-6 lg:gap-12 lg:text-base',
          {
            'md:flex': !isSidebarOpen,
            'lg:flex': isSidebarOpen,
            'blur-[1px]': rescanInfo?.rescanning === true,
          },
        )}
      >
        <Link to={rescanningRoute ? '#' : routes.receive} className="hover:text-brand-nav-foreground">
          {t('navbar.tab_receive')}
        </Link>
        <Link to={rescanningRoute ? '#' : routes.send} className="hover:text-brand-nav-foreground relative">
          <WithActivityIndicator active={singleCoinJoinRunning}>{t('navbar.tab_send')}</WithActivityIndicator>
        </Link>
        <Link to={rescanningRoute ? '#' : routes.earn} className="hover:text-brand-nav-foreground relative">
          <WithActivityIndicator active={makerRunning}>{t('navbar.tab_earn')}</WithActivityIndicator>
        </Link>
        <span className="text-border select-none">|</span>
        <Link to={rescanningRoute ? '#' : routes.sweep} className="hover:text-brand-nav-foreground relative">
          <WithActivityIndicator active={schedulerRunning}>{t('navbar.tab_sweep')}</WithActivityIndicator>
        </Link>
      </div>
      <div className="flex min-w-0 flex-1 items-center justify-end gap-1 sm:gap-2">
        {rescanningRoute && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                className="text-brand-success/80 hover:text-brand-success"
                variant="ghost-navbar"
                size="icon"
                onClick={() => void navigate(rescanningRoute)}
                aria-label={t('navbar.text_rescan_in_progress')}
              >
                <PackageSearchIcon className="motion-safe:animate-pulse" />
              </Button>
            </TooltipTrigger>
            <TooltipContent side={tooltipSide}>{t('navbar.text_rescan_in_progress')}</TooltipContent>
          </Tooltip>
        )}
        {joiningRoute && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                className="text-brand-success/80 hover:text-brand-success"
                variant="ghost-navbar"
                size="icon"
                onClick={() => void navigate(joiningRoute)}
                aria-label={t('navbar.joining_in_progress')}
              >
                <ShuffleIcon className="motion-safe:animate-pulse" />
              </Button>
            </TooltipTrigger>
            <TooltipContent side={tooltipSide}>{t('navbar.joining_in_progress')}</TooltipContent>
          </Tooltip>
        )}

        <ThemeToggleButton
          className="hidden sm:flex"
          variant="ghost-navbar"
          theme={theme}
          onClick={toggleTheme}
          tooltipSide={tooltipSide}
        />

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              data-tour-id="settings-button"
              variant="ghost-navbar"
              size="icon"
              onClick={() => void navigate(routes.settings)}
              aria-label={t('navbar.menu_mobile_settings')}
            >
              <SettingsIcon />
            </Button>
          </TooltipTrigger>
          <TooltipContent side={tooltipSide}>{t('navbar.menu_mobile_settings')}</TooltipContent>
        </Tooltip>

        {!serviceRunning && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                className="hidden sm:flex"
                variant="ghost-navbar"
                size="icon"
                onClick={() => void lockWalletMutation.mutateAsync({ navigate, t })}
                aria-label={t('settings.button_lock_wallet')}
                disabled={lockWalletMutation.isPending}
              >
                {lockWalletMutation.isPending ? <Spinner /> : <LockKeyholeIcon />}
              </Button>
            </TooltipTrigger>
            <TooltipContent side={tooltipSide}>{t('settings.button_lock_wallet')}</TooltipContent>
          </Tooltip>
        )}
        {serviceRunning && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                className="hidden sm:flex"
                variant="ghost-navbar"
                size="icon"
                onClick={() => void logoutMutation.mutateAsync({ navigate })}
                aria-label={t('navbar.button_logout')}
                disabled={logoutMutation.isPending}
              >
                {logoutMutation.isPending ? <Spinner /> : <LogOutIcon />}
              </Button>
            </TooltipTrigger>
            <TooltipContent side={tooltipSide}>{t('navbar.button_logout')}</TooltipContent>
          </Tooltip>
        )}
        {sidebarTrigger}
      </div>
    </header>
  )
}
