import type { SessionResponse } from '@joinmarket-webui/joinmarket-api-ts/jm'
import { useQuery } from '@tanstack/react-query'
import { act, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SendFormValues } from '@/components/send/types'
import { noop } from '@/lib/utils'
import { type PaymentAttempt } from '@/store/paymentAttemptStore'
import { useJamSessionInfoContext } from './JamSessionInfoContext'
import { JamSessionInfoContextProvider } from './JamSessionInfoContextProvider'

const mocks = vi.hoisted(() => ({
  sessionData: undefined as SessionResponse | undefined,
  rescanData: undefined as { rescanning: boolean; progress?: number | null } | undefined,
  dataUpdatedAt: 0,
}))

vi.mock('@joinmarket-webui/joinmarket-api-ts/@tanstack/react-query', () => ({
  getrescaninfoOptions: vi.fn(() => ({
    queryKey: ['rescan-info'],
    queryFn: vi.fn(),
  })),
  sessionOptions: vi.fn(() => ({
    queryKey: ['session-info'],
    queryFn: vi.fn(),
  })),
  takerstatusOptions: vi.fn(() => ({
    queryKey: ['taker-status'],
    queryFn: vi.fn(),
  })),
}))

vi.mock('@tanstack/react-query', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@tanstack/react-query')>()
  return {
    ...actual,
    useQuery: vi.fn((options?: { queryKey?: unknown[] }) => {
      if (options?.queryKey?.[0] === 'rescan-info') {
        return {
          data: mocks.rescanData,
          dataUpdatedAt: mocks.dataUpdatedAt,
          refetch: noop,
        }
      }
      if (options?.queryKey?.[0] === 'session-info') {
        return {
          data: mocks.sessionData,
          dataUpdatedAt: 0,
          refetch: noop,
        }
      }
      return {
        data: undefined,
        dataUpdatedAt: 0,
        refetch: noop,
      }
    }),
  }
})

vi.mock('@/hooks/useApiClient', () => ({
  useApiClient: () => ({}),
}))

const paymentAttempt: PaymentAttempt = {
  createdAt: 1,
  utxosHashHex: 'hash',
  walletFileName: 'wallet.jmdat',
  data: { isCoinJoin: true } as SendFormValues,
}

const Consumer = () => {
  const context = useJamSessionInfoContext()
  return (
    <div>
      <span>{context.blockHeight}</span>
      <span>{context.takerInfo.running ? 'running' : 'idle'}</span>
      <span>{context.takerInfo.currentPaymentAttempt?.walletFileName ?? 'no-payment'}</span>
      <span data-testid="rescanning">{context.rescanInfo.rescanning ? 'rescanning' : 'not-rescanning'}</span>
      <span>{context.rescanInfo.progress ?? 0}</span>
      <span data-testid="rescan-percentage">{context.rescanInfo.progressInPercentage ?? 'no-percentage'}</span>
      <button type="button" onClick={() => context.setCurrentPaymentAttempt(paymentAttempt)}>
        set
      </button>
      <button type="button" onClick={() => context.clearCurrentPaymentAttempt()}>
        clear
      </button>
      <button
        type="button"
        onClick={() =>
          context.setRescanInfo({
            updatedAt: 200,
            rescanning: false,
            progress: 1,
            progressInPercentage: '100.0',
          })
        }
      >
        set-rescan
      </button>
    </div>
  )
}

describe('<JamSessionInfoContextProvider />', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    sessionStorage.clear()
    mocks.rescanData = undefined
    mocks.dataUpdatedAt = 0
    mocks.sessionData = {
      block_height: 123,
      coinjoin_in_process: true,
      rescanning: false,
    } as SessionResponse
  })

  it('provides session state and payment attempt helpers', () => {
    render(
      <JamSessionInfoContextProvider walletFileName="wallet.jmdat">
        <Consumer />
      </JamSessionInfoContextProvider>,
    )

    expect(screen.getByText('123')).toBeInTheDocument()
    expect(screen.getByText('running')).toBeInTheDocument()
    expect(screen.getByText('no-payment')).toBeInTheDocument()

    act(() => screen.getByRole('button', { name: 'set' }).click())
    expect(screen.getByText('wallet.jmdat')).toBeInTheDocument()

    act(() => screen.getByRole('button', { name: 'clear' }).click())
    expect(screen.getByText('no-payment')).toBeInTheDocument()
  })

  it('does not report a progress while the session is still rescanning', () => {
    // JoinMarket NG reports no rescan progress, even while the session reports a rescan
    mocks.rescanData = { rescanning: false, progress: null }
    mocks.dataUpdatedAt = 100
    mocks.sessionData = {
      block_height: 123,
      coinjoin_in_process: false,
      rescanning: true,
    } as SessionResponse

    render(
      <JamSessionInfoContextProvider walletFileName="wallet.jmdat">
        <Consumer />
      </JamSessionInfoContextProvider>,
    )

    expect(screen.getByTestId('rescanning')).toHaveTextContent('rescanning')
    expect(screen.getByTestId('rescan-percentage')).toHaveTextContent('no-percentage')
  })

  it('reports the progress of a running rescan', () => {
    mocks.rescanData = { rescanning: true, progress: 0.5 }
    mocks.dataUpdatedAt = 100
    mocks.sessionData = {
      block_height: 123,
      coinjoin_in_process: false,
      rescanning: true,
    } as SessionResponse

    render(
      <JamSessionInfoContextProvider walletFileName="wallet.jmdat">
        <Consumer />
      </JamSessionInfoContextProvider>,
    )

    expect(screen.getByTestId('rescanning')).toHaveTextContent('rescanning')
    expect(screen.getByTestId('rescan-percentage')).toHaveTextContent('50.0')
  })

  it('reports the rescan as finished once neither the session nor the rescan info report it', () => {
    mocks.rescanData = { rescanning: false, progress: null }
    mocks.dataUpdatedAt = 100
    mocks.sessionData = {
      block_height: 123,
      coinjoin_in_process: false,
      rescanning: false,
    } as SessionResponse

    render(
      <JamSessionInfoContextProvider walletFileName="wallet.jmdat">
        <Consumer />
      </JamSessionInfoContextProvider>,
    )

    expect(screen.getByTestId('rescanning')).toHaveTextContent('not-rescanning')
  })

  it('derives rescanInfo without triggering an extra render-phase state update', () => {
    mocks.rescanData = { rescanning: false, progress: null }
    mocks.dataUpdatedAt = 100
    mocks.sessionData = {
      block_height: 123,
      coinjoin_in_process: false,
      rescanning: true,
    } as SessionResponse

    vi.mocked(useQuery).mockClear()

    render(
      <JamSessionInfoContextProvider walletFileName="wallet.jmdat">
        <Consumer />
      </JamSessionInfoContextProvider>,
    )

    // JamSessionInfoContextProvider calls useQuery 3 times per render; a render-phase setState would double this to 6
    expect(vi.mocked(useQuery)).toHaveBeenCalledTimes(3)
    expect(screen.getByTestId('rescanning')).toHaveTextContent('rescanning')
  })

  it('does not overwrite newer local rescanInfo with stale query data', () => {
    mocks.rescanData = { rescanning: true, progress: 0.25 }
    mocks.dataUpdatedAt = 100
    mocks.sessionData = {
      block_height: 123,
      coinjoin_in_process: false,
      rescanning: true,
    } as SessionResponse

    const { rerender } = render(
      <JamSessionInfoContextProvider walletFileName="wallet.jmdat">
        <Consumer />
      </JamSessionInfoContextProvider>,
    )

    expect(screen.getByText('rescanning')).toBeInTheDocument()
    expect(screen.getByText('0.25')).toBeInTheDocument()

    // Simulate a local update (e.g. user/component sets updatedAt: 200, rescanning: false)
    act(() => screen.getByRole('button', { name: 'set-rescan' }).click())
    expect(screen.getByText('not-rescanning')).toBeInTheDocument()
    expect(screen.getByText('1')).toBeInTheDocument()

    // Stale query data (dataUpdatedAt: 150 < 200) arrives on rerender — must not overwrite local state
    mocks.rescanData = { rescanning: true, progress: 0.5 }
    mocks.dataUpdatedAt = 150
    rerender(
      <JamSessionInfoContextProvider walletFileName="wallet.jmdat">
        <Consumer />
      </JamSessionInfoContextProvider>,
    )

    expect(screen.getByText('not-rescanning')).toBeInTheDocument()
    expect(screen.getByText('1')).toBeInTheDocument()
  })
})
