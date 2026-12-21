import type { ComponentProps, ReactNode } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { AppNavbar } from './AppNavbar'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, options?: Record<string, unknown>) => key + (options ? ' ' + JSON.stringify(options) : ''),
  }),
}))

const navigate = vi.hoisted(() => vi.fn())

vi.mock('react-router-dom', () => ({
  useNavigate: () => navigate,
  Link: ({ children, to }: { children?: ReactNode; to: string }) => <a href={to}>{children}</a>,
}))

vi.mock('@tanstack/react-query', () => ({
  useMutation: () => ({ mutateAsync: vi.fn().mockResolvedValue(undefined), isPending: false }),
}))

vi.mock('@/components/ui/jam/Balance', () => ({
  Balance: ({ valueString }: { valueString?: string }) => <span data-testid="balance">{valueString}</span>,
}))

const LOCK_WALLET_LABEL = 'settings.button_lock_wallet'
const LOGOUT_LABEL = 'navbar.button_logout'

const defaults: ComponentProps<typeof AppNavbar> = {
  theme: 'dark',
  toggleTheme: vi.fn(),
  onLogout: vi.fn().mockResolvedValue(undefined),
  onLockWallet: vi.fn().mockResolvedValue(undefined),
  walletName: 'Satoshi',
  totalBalance: 21_000_000,
}

const queryLockWalletButton = () => screen.queryByRole('button', { name: LOCK_WALLET_LABEL })
const queryLogoutButton = () => screen.queryByRole('button', { name: LOGOUT_LABEL })

describe('AppNavbar lock/logout toggle', () => {
  it('shows "lock wallet" and hides "logout" when idle', () => {
    render(<AppNavbar {...defaults} />)

    expect(queryLockWalletButton()).toBeInTheDocument()
    expect(queryLogoutButton()).not.toBeInTheDocument()
  })

  it('shows "logout" and hides "lock wallet" while the maker is running', () => {
    render(<AppNavbar {...defaults} makerInfo={{ running: true }} takerInfo={{ running: false }} />)

    expect(queryLogoutButton()).toBeInTheDocument()
    expect(queryLockWalletButton()).not.toBeInTheDocument()
  })

  it('shows "logout" and hides "lock wallet" while a taker coinjoin is running', () => {
    render(<AppNavbar {...defaults} makerInfo={{ running: false }} takerInfo={{ running: true }} />)

    expect(queryLogoutButton()).toBeInTheDocument()
    expect(queryLockWalletButton()).not.toBeInTheDocument()
  })

  it('shows "logout" and hides "lock wallet" while the scheduler is running', () => {
    render(
      <AppNavbar
        {...defaults}
        makerInfo={{ running: false }}
        takerInfo={{ running: true }}
        schedulerInfo={{ running: true }}
      />,
    )

    expect(queryLogoutButton()).toBeInTheDocument()
    expect(queryLockWalletButton()).not.toBeInTheDocument()
  })

  it('shows "logout" and hides "lock wallet" while only the taker status reports a running taker', () => {
    render(<AppNavbar {...defaults} takerInfo={{ running: true }} />)

    expect(queryLogoutButton()).toBeInTheDocument()
    expect(queryLockWalletButton()).not.toBeInTheDocument()
  })

  it('shows "logout" and hides "lock wallet" while a rescan is in progress', () => {
    render(<AppNavbar {...defaults} rescanInfo={{ rescanning: true, progress: undefined }} />)

    expect(queryLogoutButton()).toBeInTheDocument()
    expect(queryLockWalletButton()).not.toBeInTheDocument()
  })
})

const clickJoiningIndicator = () => fireEvent.click(screen.getByRole('button', { name: 'navbar.joining_in_progress' }))

describe('AppNavbar joining indicator', () => {
  it('leads to the sweep page while the scheduler is running', () => {
    navigate.mockClear()
    render(
      <AppNavbar
        {...defaults}
        makerInfo={{ running: false }}
        takerInfo={{ running: true }}
        schedulerInfo={{ running: true }}
      />,
    )

    clickJoiningIndicator()
    expect(navigate).toHaveBeenCalledWith('/sweep')
  })

  it('leads to the send page while a single collaborative transaction is running', () => {
    navigate.mockClear()
    render(
      <AppNavbar
        {...defaults}
        makerInfo={{ running: false }}
        takerInfo={{ running: true }}
        schedulerInfo={{ running: false }}
      />,
    )

    clickJoiningIndicator()
    expect(navigate).toHaveBeenCalledWith('/send')
  })

  it('leads to the earn page while only the maker is running', () => {
    navigate.mockClear()
    render(<AppNavbar {...defaults} makerInfo={{ running: true }} takerInfo={{ running: false }} />)

    clickJoiningIndicator()
    expect(navigate).toHaveBeenCalledWith('/earn')
  })
})
