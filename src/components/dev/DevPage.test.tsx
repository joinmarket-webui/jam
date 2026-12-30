import type { ReactNode } from 'react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import DevPage from './DevPage'

vi.mock('react-router-dom', () => ({
  Link: ({ children, to }: { children: ReactNode; to: string }) => <a href={to}>{children}</a>,
}))

vi.mock('zustand', async (importOriginal) => {
  const actual = await importOriginal<typeof import('zustand')>()
  return {
    ...actual,
    useStore: () => ({ some: 'state' }),
  }
})

vi.mock('@/hooks/useFeeConfigValidation', () => ({
  useFeeConfigValidation: () => ({
    feeConfigValues: {},
    isLoading: false,
    maxFeesConfigMissing: false,
    refetchAll: vi.fn(),
  }),
}))

vi.mock('@/context/JamWalletInfoContext', () => ({
  useJars: () => [],
  useWalletBalanceSummary: () => ({}),
}))

vi.mock('@/hooks/useApiClient', () => ({
  useApiClient: () => ({}),
}))

vi.mock('@joinmarket-webui/joinmarket-api-ts/@tanstack/react-query', () => ({
  sessionOptions: () => ({ queryKey: ['session'], queryFn: vi.fn() }),
}))

const useQueryMock = vi.hoisted(() => vi.fn(() => ({ data: { session: true, wallet_name: 'test.jmdat' } })))

vi.mock('@tanstack/react-query', () => ({
  useQuery: useQueryMock,
}))

vi.mock('@/components/settings/fees/FeeConfigDialog', () => ({
  FeeConfigDialog: () => <div data-testid="fee-config-dialog" />,
}))

vi.mock('./FeeConfigTestComponent', () => ({
  FeeConfigTestComponent: () => <div data-testid="fee-config-test" />,
}))

describe('DevPage', () => {
  it('renders correctly', () => {
    render(<DevPage walletFileName="test.jmdat" />)

    expect(screen.getByText('Development specific information')).toBeInTheDocument()
    expect(screen.getAllByText('Config')[0]).toBeInTheDocument()
    expect(screen.getAllByText('Wallet')[0]).toBeInTheDocument()
    expect(screen.getAllByText('Links')[0]).toBeInTheDocument()
  })

  it('renders tabs', () => {
    render(<DevPage walletFileName="test.jmdat" />)

    // Check Config tab
    expect(screen.getByText(/import\.meta\.env/)).toBeInTheDocument()
    expect(screen.getByText('useQuery(session):')).toBeInTheDocument()
    expect(screen.getByText(/"wallet_name": "test.jmdat"/)).toBeInTheDocument()

    // Check FeeConfig validations
    expect(screen.getByTestId('fee-config-dialog')).toBeInTheDocument()
    expect(screen.getByTestId('fee-config-test')).toBeInTheDocument()
  })

  it('observes the session query without fetching it or keeping it cached longer than the provider does', () => {
    render(<DevPage walletFileName="test.jmdat" />)

    expect(useQueryMock).toHaveBeenCalledWith(
      expect.objectContaining({ queryKey: ['session'], enabled: false, gcTime: 1 }),
    )
  })
})
