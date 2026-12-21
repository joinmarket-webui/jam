import type { ReactNode } from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { useQueryJamInfo } from '@/hooks/useQueryJamInfo'
import { parseSemanticVersion, UNKNOWN_VERSION, type WalletFileName } from '@/lib/utils'
import { Layout } from './Layout'

const mocks = vi.hoisted(() => ({
  cheatsheetOpen: false,
  navigate: vi.fn(),
  onCheatsheetOpenChange: vi.fn<(open: boolean) => void>(),
  pathname: '/',
  setTheme: vi.fn(),
  theme: 'dark',
  backendInfo: undefined as ReturnType<typeof useQueryJamInfo> | undefined,
}))

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
  Trans: ({ i18nKey, children }: { i18nKey?: string; children?: React.ReactNode }) => children ?? i18nKey ?? null,
}))

vi.mock('react-router-dom', () => ({
  useLocation: () => ({
    pathname: mocks.pathname,
  }),
  useNavigate: () => mocks.navigate,
}))

vi.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({
    theme: mocks.theme,
    setTheme: mocks.setTheme,
  }),
}))

vi.mock('@/components/layout/AppNavbar', () => ({
  AppNavbar: ({
    onLockWallet,
    onLogout,
    makerInfo,
    takerInfo,
    sidebarTrigger,
    theme,
    toggleTheme,
    totalBalance,
    walletName,
  }: {
    onLockWallet: () => Promise<void>
    onLogout: () => Promise<void>
    makerInfo?: { running: boolean }
    takerInfo?: { running: boolean }
    sidebarTrigger: ReactNode
    theme: string
    toggleTheme: () => void
    totalBalance: number
    walletName: string
  }) => (
    <nav>
      navbar:{theme}:{walletName}:{totalBalance}:maker={String(makerInfo?.running)}:taker={String(takerInfo?.running)}
      {sidebarTrigger}
      <button type="button" onClick={toggleTheme}>
        toggle-theme
      </button>
      <button type="button" onClick={() => void onLogout()}>
        logout
      </button>
      <button type="button" onClick={() => void onLockWallet()}>
        lock-wallet
      </button>
    </nav>
  ),
}))

vi.mock('@/components/layout/AppFooter', () => ({
  AppFooter: ({
    blockHeight,
    backendVersion,
    backendName,
    onClickCheatsheet,
    onClickLogs,
    onClickOrderbook,
  }: {
    blockHeight?: number
    backendVersion?: { raw?: string }
    backendName?: string
    onClickCheatsheet: () => void
    onClickLogs?: () => void
    onClickOrderbook: () => void
  }) => (
    <footer>
      footer;blockHeight:={blockHeight};backenVersion:={backendVersion?.raw};backendName:={backendName}
      <button type="button" onClick={onClickCheatsheet}>
        open-cheatsheet
      </button>
      <button type="button" onClick={onClickOrderbook}>
        open-orderbook
      </button>
      {onClickLogs && (
        <button type="button" onClick={onClickLogs}>
          open-logs
        </button>
      )}
    </footer>
  ),
}))

vi.mock('@/components/ui/sidebar', () => ({
  SidebarProvider: ({ children, defaultOpen }: { children: ReactNode; defaultOpen: boolean }) => (
    <div data-default-open={String(defaultOpen)}>{children}</div>
  ),
  SidebarTrigger: ({ side }: { side: string }) => <button type="button">sidebar-trigger:{side}</button>,
}))

vi.mock('@/components/ui/use-sidebar', () => ({
  useSidebar: () => ({
    open: false,
    toggleSidebar: vi.fn(),
  }),
}))

vi.mock('@/context/JamSessionInfoContext', () => ({
  useJamSessionInfoContext: () => ({
    blockHeight: 123,
    schedulerInfo: { running: false },
    makerInfo: { running: true, offers: [] },
    takerInfo: { running: false },
  }),
  useRescanStatus: () => ({
    rescanInfo: undefined,
  }),
}))

vi.mock('@/context/JamWalletInfoContext', () => ({
  useJamWalletInfoContext: () => ({
    isFetching: false,
    isLoading: false,
    walletBalanceSummary: {
      calculatedTotalBalanceInSats: 9876,
    },
    walletName: 'test-wallet',
  }),
}))

vi.mock('@/context/JmWebsocketContext', () => ({
  useJmWebsocketContext: () => ({
    websocket: { connected: true },
  }),
}))

vi.mock('@/hooks/useCheatsheet', () => ({
  useCheatsheet: () => ({
    onOpenChange: mocks.onCheatsheetOpenChange,
    open: mocks.cheatsheetOpen,
  }),
}))

vi.mock('@/hooks/useQueryJamInfo', () => ({
  useQueryJamInfo: () => {
    return (
      mocks.backendInfo ?? {
        backendName: 'mocked',
        backendVersion: UNKNOWN_VERSION,
      }
    )
  },
}))

vi.mock('@/components/ui/jam/Cheatsheet', () => ({
  Cheatsheet: ({ open }: { open: boolean }) => <div>cheatsheet:{String(open)}</div>,
}))

vi.mock('@/components/orderbook/OrderbookOverlay', () => ({
  OrderbookOverlay: ({ open }: { open: boolean }) => <div>orderbook-overlay:{String(open)}</div>,
}))

vi.mock('@/components/LogsOverlay', () => ({
  LogsOverlay: ({ open }: { open: boolean }) => <div>logs-overlay:{String(open)}</div>,
}))

vi.mock('@/components/layout/AppSidebar', () => ({
  AppSidebar: ({ side }: { side: string }) => <aside>sidebar:{side}</aside>,
}))

vi.mock('@/components/layout/PostLoginOnboardingTour', () => ({
  PostLoginOnboardingTour: ({ enabled }: { enabled: boolean }) => <div>tour-enabled:{String(enabled)}</div>,
}))

const walletFileName = 'wallet.jmdat' as WalletFileName

describe('Layout', () => {
  beforeEach(() => {
    mocks.cheatsheetOpen = false
    mocks.pathname = '/'
    mocks.theme = 'dark'
    mocks.navigate.mockReset()
    mocks.onCheatsheetOpenChange.mockReset()
    mocks.setTheme.mockReset()
    mocks.backendInfo = undefined
  })

  it('wires navbar, footer actions, overlays, and shortcuts', async () => {
    const onLogout = vi.fn<() => Promise<void>>().mockResolvedValue(undefined)
    const onLockWallet = vi.fn<() => Promise<void>>().mockResolvedValue(undefined)

    render(
      <Layout walletFileName={walletFileName} onLogout={onLogout} onLockWallet={onLockWallet}>
        <section>page-content</section>
      </Layout>,
    )

    expect(screen.getByText('page-content')).toBeInTheDocument()
    expect(screen.getByText(/:maker=true:taker=false$/)).toBeInTheDocument()
    expect(screen.getByText('footer;blockHeight:=123;backenVersion:=unknown;backendName:=mocked')).toBeInTheDocument()
    expect(screen.getByText('sidebar:right')).toBeInTheDocument()
    expect(screen.getByText('tour-enabled:true')).toBeInTheDocument()

    fireEvent.click(screen.getByText('toggle-theme'))
    expect(mocks.setTheme).toHaveBeenCalledWith('light')

    fireEvent.click(screen.getByText('logout'))
    fireEvent.click(screen.getByText('lock-wallet'))

    await waitFor(() => {
      expect(onLogout).toHaveBeenCalledTimes(1)
      expect(onLockWallet).toHaveBeenCalledTimes(1)
    })

    fireEvent.click(screen.getByText('open-cheatsheet'))
    expect(mocks.onCheatsheetOpenChange).toHaveBeenCalledWith(true)

    fireEvent.click(screen.getByText('open-orderbook'))
    expect(screen.getByText('orderbook-overlay:true')).toBeInTheDocument()

    fireEvent.keyDown(window, { key: 'l', metaKey: true })
    expect(screen.getByText('logs-overlay:true')).toBeInTheDocument()

    fireEvent.keyDown(window, { key: 'l', ctrlKey: true })
    expect(screen.getByText('logs-overlay:false')).toBeInTheDocument()
  })

  it('uses standalone backend label with native version fallback when standalone version is not semantic', () => {
    mocks.backendInfo = { backendName: 'joinmarket-ng', backendVersion: parseSemanticVersion('0.34.2') }

    render(
      <Layout walletFileName={walletFileName} onLogout={vi.fn()} onLockWallet={vi.fn()}>
        <section>page-content</section>
      </Layout>,
    )

    expect(
      screen.getByText('footer;blockHeight:=123;backenVersion:=0.34.2;backendName:=joinmarket-ng'),
    ).toBeInTheDocument()
  })

  it('disables onboarding when the route requires it', () => {
    mocks.cheatsheetOpen = true
    mocks.pathname = '/send'

    render(
      <Layout walletFileName={walletFileName} onLogout={vi.fn()} onLockWallet={vi.fn()}>
        <section>send-content</section>
      </Layout>,
    )

    expect(screen.getByText('cheatsheet:true')).toBeInTheDocument()
    expect(screen.getByText('tour-enabled:false')).toBeInTheDocument()
  })
})
