import type { RescanInfoResponse, SessionResponse } from '@joinmarket-webui/joinmarket-api-ts/jm'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useStartRescan } from '@/hooks/useRescan'
import { useRescanStatus } from './JamSessionInfoContext'
import { JamSessionInfoContextProvider } from './JamSessionInfoContextProvider'

const { POLLING_INTERVAL, MIN_DISPLAY_DURATION } = vi.hoisted(() => ({
  POLLING_INTERVAL: 50,
  MIN_DISPLAY_DURATION: 300,
}))

const mocks = vi.hoisted(() => ({
  session: undefined as SessionResponse | undefined,
  sessionQueryFn: vi.fn<() => Promise<SessionResponse | null>>(),
  rescanStatus: undefined as RescanInfoResponse | undefined,
  rescanStatusQueryFn: vi.fn<() => Promise<RescanInfoResponse>>(),
  rescanblockchain: vi.fn<() => Promise<{ data: unknown }>>(),
}))

vi.mock('@joinmarket-webui/joinmarket-api-ts/@tanstack/react-query', () => ({
  getrescaninfoOptions: vi.fn(({ path }: { path: { walletname: string } }) => ({
    queryKey: ['rescan-info', path.walletname],
    queryFn: () => mocks.rescanStatusQueryFn(),
  })),
  sessionOptions: vi.fn(() => ({
    queryKey: ['session'],
    queryFn: () => mocks.sessionQueryFn(),
  })),
  takerstatusOptions: vi.fn(() => ({
    queryKey: ['taker-status'],
    queryFn: () => Promise.resolve({ running: false, status: null }),
  })),
}))

vi.mock('@joinmarket-webui/joinmarket-api-ts/jm', () => ({
  rescanblockchain: () => mocks.rescanblockchain(),
}))

vi.mock('@/constants/jam', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/constants/jam')>()
  return {
    ...actual,
    JAM_RESCAN_PROGRESS_INTERVAL: POLLING_INTERVAL,
    JAM_RESCAN_MIN_DISPLAY_DURATION: MIN_DISPLAY_DURATION,
  }
})

vi.mock('@/hooks/useApiClient', () => ({
  useApiClient: () => ({}),
}))

const Consumer = () => {
  const { rescanInfo } = useRescanStatus()
  const startRescan = useStartRescan()
  return (
    <div>
      <span data-testid="rescanning">{String(rescanInfo.rescanning)}</span>
      <span data-testid="progress">{rescanInfo.progressInPercentage ?? '-'}</span>
      <button
        type="button"
        onClick={() => startRescan.mutate({ walletFileName: 'wallet.jmdat', blockHeight: 0 }, { onError: () => {} })}
      >
        start
      </button>
    </div>
  )
}

const setSession = (session: Partial<SessionResponse>) => {
  mocks.session = { session: true, maker_running: false, coinjoin_in_process: false, ...session }
}

let queryClient: QueryClient | undefined

const renderProvider = () => {
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  queryClient.setQueryData(['session'], mocks.session)
  return render(
    <QueryClientProvider client={queryClient}>
      <JamSessionInfoContextProvider walletFileName="wallet.jmdat">
        <Consumer />
      </JamSessionInfoContextProvider>
    </QueryClientProvider>,
  )
}

const sleep = (ms: number) => act(() => new Promise((resolve) => setTimeout(resolve, ms)))

describe('<JamSessionInfoContextProvider /> rescan status', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    setSession({ rescanning: false })
    mocks.rescanStatus = { rescanning: false }
    mocks.sessionQueryFn.mockImplementation(() => Promise.resolve(mocks.session ?? null))
    mocks.rescanStatusQueryFn.mockImplementation(() => Promise.resolve(mocks.rescanStatus ?? { rescanning: false }))
    mocks.rescanblockchain.mockResolvedValue({ data: {} })
  })

  afterEach(() => {
    queryClient?.clear()
    queryClient = undefined
  })

  it('does not poll the rescan status while no rescan is running', async () => {
    renderProvider()

    await waitFor(() => expect(mocks.rescanStatusQueryFn).toHaveBeenCalledTimes(1))
    await sleep(POLLING_INTERVAL * 4)

    expect(mocks.rescanStatusQueryFn).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('rescanning')).toHaveTextContent('false')
  })

  it('reports a running rescan with its progress and polls until it has finished', async () => {
    setSession({ rescanning: true })
    mocks.rescanStatus = { rescanning: true, progress: 0.5 }
    renderProvider()

    await waitFor(() => expect(screen.getByTestId('progress')).toHaveTextContent('50.0'))
    expect(screen.getByTestId('rescanning')).toHaveTextContent('true')

    setSession({ rescanning: false })
    mocks.rescanStatus = { rescanning: false }

    await waitFor(() => expect(screen.getByTestId('rescanning')).toHaveTextContent('false'))
    expect(screen.getByTestId('progress')).toHaveTextContent('-')

    const callsAfterRescan = mocks.rescanStatusQueryFn.mock.calls.length
    await sleep(POLLING_INTERVAL * 4)
    expect(mocks.rescanStatusQueryFn).toHaveBeenCalledTimes(callsAfterRescan)
  })

  it('reports no progress once the rescan has finished, even while the session still reports it', async () => {
    // the session is fetched less often and can still report a rescan that has just finished
    setSession({ rescanning: true })
    mocks.rescanStatus = { rescanning: false, progress: 1 }
    mocks.sessionQueryFn.mockImplementation(() => new Promise(() => {}))
    renderProvider()

    await waitFor(() => expect(mocks.rescanStatusQueryFn).toHaveBeenCalled())
    await waitFor(() => expect(screen.getByTestId('rescanning')).toHaveTextContent('false'))
    expect(screen.getByTestId('progress')).toHaveTextContent('-')
  })

  it('refetches the session when it still reports a rescan that has finished', async () => {
    setSession({ rescanning: true })
    mocks.rescanStatus = { rescanning: false }
    renderProvider()

    await waitFor(() => expect(mocks.rescanStatusQueryFn).toHaveBeenCalled())
    const sessionCalls = mocks.sessionQueryFn.mock.calls.length
    setSession({ rescanning: false })

    await waitFor(() => expect(mocks.sessionQueryFn.mock.calls.length).toBeGreaterThan(sessionCalls))
    expect(queryClient?.getQueryData(['session'])).toEqual(expect.objectContaining({ rescanning: false }))
  })

  it('picks up a rescan started elsewhere once the session reports it', async () => {
    renderProvider()
    await waitFor(() => expect(mocks.rescanStatusQueryFn).toHaveBeenCalledTimes(1))

    mocks.rescanStatus = { rescanning: true, progress: 0.25 }
    setSession({ rescanning: true })
    act(() => {
      queryClient?.setQueryData(['session'], mocks.session)
    })

    await waitFor(() => expect(screen.getByTestId('progress')).toHaveTextContent('25.0'))
    expect(screen.getByTestId('rescanning')).toHaveTextContent('true')
  })

  it('shows a quick rescan for a minimum duration after it has been started', async () => {
    renderProvider()
    await waitFor(() => expect(mocks.rescanStatusQueryFn).toHaveBeenCalledTimes(1))

    // the rescan has already finished when the status is fetched (e.g. on regtest)
    act(() => screen.getByRole('button', { name: 'start' }).click())

    await waitFor(() => expect(screen.getByTestId('rescanning')).toHaveTextContent('true'))
    await waitFor(() => expect(mocks.rescanStatusQueryFn).toHaveBeenCalledTimes(2))
    await sleep(MIN_DISPLAY_DURATION / 2)
    expect(screen.getByTestId('rescanning')).toHaveTextContent('true')

    await waitFor(() => expect(screen.getByTestId('rescanning')).toHaveTextContent('false'), {
      timeout: MIN_DISPLAY_DURATION * 2,
    })
  })

  it('does not report a rescan that could not be started', async () => {
    mocks.rescanblockchain.mockRejectedValue(new Error('rescan failed'))
    renderProvider()
    await waitFor(() => expect(mocks.rescanStatusQueryFn).toHaveBeenCalledTimes(1))

    act(() => screen.getByRole('button', { name: 'start' }).click())

    await waitFor(() => expect(mocks.rescanblockchain).toHaveBeenCalled())
    await sleep(POLLING_INTERVAL)
    expect(screen.getByTestId('rescanning')).toHaveTextContent('false')
    expect(mocks.rescanStatusQueryFn).toHaveBeenCalledTimes(1)
  })
})
