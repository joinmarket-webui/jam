import type { SessionResponse } from '@joinmarket-webui/joinmarket-api-ts/jm'
import { act, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SendFormValues } from '@/components/send/types'
import { noop } from '@/lib/utils'
import { type PaymentAttempt } from '@/store/paymentAttemptStore'
import { useJamSessionInfoContext } from './JamSessionInfoContext'
import { JamSessionInfoContextProvider } from './JamSessionInfoContextProvider'

const mocks = vi.hoisted(() => ({
  sessionData: undefined as SessionResponse | undefined,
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
    // the rescan status is tested with a real query client (see `JamSessionInfoContextProvider.rescan.test.tsx`)
    useMutationState: vi.fn(() => []),
    useQuery: vi.fn((options?: { queryKey?: unknown[] }) => {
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
      <button type="button" onClick={() => context.setCurrentPaymentAttempt(paymentAttempt)}>
        set
      </button>
      <button type="button" onClick={() => context.clearCurrentPaymentAttempt()}>
        clear
      </button>
    </div>
  )
}

const SchedulerConsumer = () => {
  const { schedulerInfo } = useJamSessionInfoContext()
  return <span>{schedulerInfo.running ? 'scheduler-running' : 'scheduler-idle'}</span>
}

const SessionDomainInfoConsumer = () => {
  const { walletSessionInfo, makerInfo } = useJamSessionInfoContext()
  return (
    <>
      <pre data-testid="wallet-session-info">{JSON.stringify(walletSessionInfo)}</pre>
      <pre data-testid="maker-info">{JSON.stringify(makerInfo)}</pre>
    </>
  )
}

const renderDomainInfo = () => {
  render(
    <JamSessionInfoContextProvider walletFileName="wallet.jmdat">
      <SessionDomainInfoConsumer />
    </JamSessionInfoContextProvider>,
  )
  return {
    walletSessionInfo: JSON.parse(screen.getByTestId('wallet-session-info').textContent ?? '') as unknown,
    makerInfo: JSON.parse(screen.getByTestId('maker-info').textContent ?? '') as unknown,
  }
}

const OFFER = { oid: 0, ordertype: 'sw0absoffer', minsize: 100_000, maxsize: 158_159, txfee: 0, cjfee: '0' }

const SCHEDULE = [[0, 0, 3, 'INTERNAL', 0, 0]] as unknown as SessionResponse['schedule']

describe('<JamSessionInfoContextProvider />', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    sessionStorage.clear()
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

  it('reports the scheduler as running while the taker runs a schedule', () => {
    mocks.sessionData = {
      block_height: 123,
      coinjoin_in_process: true,
      rescanning: false,
      schedule: [[0, 0, 3, 'INTERNAL', 0, 0]],
    } as unknown as SessionResponse
    const Capture = () => {
      const { schedulerInfo, takerInfo } = useJamSessionInfoContext()
      return (
        <output>{JSON.stringify({ schedulerInfo, takerHasScheduler: Object.hasOwn(takerInfo, 'scheduler') })}</output>
      )
    }
    render(
      <JamSessionInfoContextProvider walletFileName="wallet.jmdat">
        <Capture />
      </JamSessionInfoContextProvider>,
    )

    expect(JSON.parse(screen.getByRole('status').textContent ?? '')).toEqual({
      schedulerInfo: { running: true },
      takerHasScheduler: false,
    })
  })

  it('does not report the scheduler as running while the taker runs without a schedule', () => {
    mocks.sessionData = { coinjoin_in_process: true, schedule: null } as SessionResponse
    render(
      <JamSessionInfoContextProvider walletFileName="wallet.jmdat">
        <SchedulerConsumer />
      </JamSessionInfoContextProvider>,
    )

    expect(screen.getByText('scheduler-idle')).toBeInTheDocument()
  })

  it('does not report the scheduler as running while a schedule is present but the taker is idle', () => {
    mocks.sessionData = { coinjoin_in_process: false, schedule: SCHEDULE } as SessionResponse
    render(
      <JamSessionInfoContextProvider walletFileName="wallet.jmdat">
        <SchedulerConsumer />
      </JamSessionInfoContextProvider>,
    )

    expect(screen.getByText('scheduler-idle')).toBeInTheDocument()
  })

  it('reports the wallet session as not loaded before the first session response', () => {
    mocks.sessionData = undefined
    expect(renderDomainInfo().walletSessionInfo).toEqual({ loaded: false, active: false })
  })

  it('reports an active wallet session with its wallet file name', () => {
    mocks.sessionData = { session: true, wallet_name: 'wallet.jmdat' } as SessionResponse
    expect(renderDomainInfo().walletSessionInfo).toEqual({
      loaded: true,
      active: true,
      walletFileName: 'wallet.jmdat',
    })
  })

  it('reports no wallet file name for an invalid wallet name', () => {
    mocks.sessionData = { session: true, wallet_name: 'not-a-wallet-file' } as SessionResponse
    expect(renderDomainInfo().walletSessionInfo).toEqual({ loaded: true, active: true })
  })

  it('reports no wallet file name without an active wallet session', () => {
    mocks.sessionData = { session: false, wallet_name: 'wallet.jmdat' } as SessionResponse
    expect(renderDomainInfo().walletSessionInfo).toEqual({ loaded: true, active: false })
  })

  it('reports the maker nickname and offers', () => {
    mocks.sessionData = {
      maker_running: true,
      nickname: 'J5Bst53GjBv3D9BA',
      offer_list: [OFFER],
    } as unknown as SessionResponse
    expect(renderDomainInfo().makerInfo).toEqual({ running: true, nickname: 'J5Bst53GjBv3D9BA', offers: [OFFER] })
  })

  it('reports no offers while the maker has none yet', () => {
    mocks.sessionData = { maker_running: true, nickname: null, offer_list: null } as SessionResponse
    expect(renderDomainInfo().makerInfo).toEqual({ running: true, offers: [] })
  })
})
