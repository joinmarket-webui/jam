import type { RescanInfoResponse } from '@joinmarket-webui/joinmarket-api-ts/jm'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { JAM_RESCAN_PROGRESS_INTERVAL } from '@/constants/jam'
import type { WalletFileName } from '@/lib/utils'
import { jmSessionStore } from '@/store/jmSessionStore'
import { useJamSessionInfoContext } from './JamSessionInfoContext'
import { JamSessionInfoContextProvider } from './JamSessionInfoContextProvider'

const REASON = "RPC error -1: Can't rescan beyond pruned data."
const FAILED: RescanInfoResponse = { rescanning: false, progress: null, error: REASON }
const RUNNING: RescanInfoResponse = { rescanning: true, progress: 0.5, error: null }
const FINISHED: RescanInfoResponse = { rescanning: false, progress: null, error: null }

const mocks = vi.hoisted(() => ({
  rescanInfoQueryFn: vi.fn<(walletFileName: string) => Promise<RescanInfoResponse>>(),
  toastError: vi.fn<(message: string) => void>(),
}))

vi.mock('@joinmarket-webui/joinmarket-api-ts/@tanstack/react-query', () => ({
  getrescaninfoOptions: vi.fn(({ path }: { path: { walletname: string } }) => ({
    queryKey: ['rescan-info', path.walletname],
    queryFn: () => mocks.rescanInfoQueryFn(path.walletname),
  })),
  sessionOptions: vi.fn(() => ({
    queryKey: ['session'],
    // never resolves: session state is controlled via the store in these tests
    queryFn: () => new Promise(() => {}),
  })),
  takerstatusOptions: vi.fn(() => ({
    queryKey: ['taker-status'],
    queryFn: () => new Promise(() => {}),
  })),
}))

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    // a new function on every render: the failure must not be announced again because of that
    t: (key: string, options?: Record<string, unknown>) => key + (options ? ' ' + JSON.stringify(options) : ''),
  }),
}))

vi.mock('sonner', () => ({
  toast: {
    error: (message: string) => mocks.toastError(message),
  },
}))

vi.mock('@/hooks/useApiClient', () => ({
  useApiClient: () => ({}),
}))

const Consumer = () => {
  const { rescanInfo, setRescanInfo } = useJamSessionInfoContext()
  return (
    <div>
      <span data-testid="rescanning">{String(rescanInfo.rescanning)}</span>
      <span data-testid="progress">{rescanInfo.progressInPercentage ?? '-'}</span>
      <span data-testid="error">{rescanInfo.error ?? '-'}</span>
      <button type="button" onClick={() => setRescanInfo({ updatedAt: Date.now(), rescanning: true })}>
        start
      </button>
    </div>
  )
}

const setSessionRescanning = (rescanning: boolean) => {
  jmSessionStore.getState().update({
    session: true,
    maker_running: false,
    coinjoin_in_process: false,
    rescanning,
  })
}

const renderProvider = () => {
  const queryClient = new QueryClient()
  const toElement = (walletFileName: WalletFileName) => (
    <QueryClientProvider client={queryClient}>
      <JamSessionInfoContextProvider walletFileName={walletFileName}>
        <Consumer />
      </JamSessionInfoContextProvider>
    </QueryClientProvider>
  )
  const { rerender } = render(toElement('wallet.jmdat'))
  return { switchWallet: (walletFileName: WalletFileName) => rerender(toElement(walletFileName)) }
}

const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
const startRescan = () => act(() => screen.getByRole('button', { name: 'start' }).click())

const expectFailure = () => {
  expect(screen.getByTestId('error')).toHaveTextContent(REASON)
  expect(screen.getByTestId('rescanning')).toHaveTextContent('false')
  expect(screen.getByTestId('progress')).toHaveTextContent('-')
}

describe('<JamSessionInfoContextProvider /> rescan', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    mocks.rescanInfoQueryFn.mockReset()
    mocks.toastError.mockReset()
    setSessionRescanning(false)
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('reports the reason when a rescan fails after it has been started', async () => {
    mocks.rescanInfoQueryFn.mockResolvedValue(FAILED)
    renderProvider()

    startRescan()
    expect(screen.getByTestId('rescanning')).toHaveTextContent('true')
    await advance(2_000)

    expectFailure()
    expect(mocks.toastError).toHaveBeenCalledExactlyOnceWith(
      `rescan_chain.error_rescan_failed ${JSON.stringify({ reason: REASON })}`,
    )
  })

  it('reports the reason when a running rescan fails', async () => {
    mocks.rescanInfoQueryFn.mockResolvedValueOnce(RUNNING).mockResolvedValue(FAILED)
    renderProvider()

    startRescan()
    await advance(2_000)
    expect(screen.getByTestId('progress')).toHaveTextContent('50.0')
    expect(mocks.toastError).not.toHaveBeenCalled()

    await advance(JAM_RESCAN_PROGRESS_INTERVAL + 2_000)
    expectFailure()
    expect(mocks.toastError).toHaveBeenCalledOnce()
  })

  it('does not report a failed rescan as running or finished while the session is outdated', async () => {
    mocks.rescanInfoQueryFn.mockResolvedValue(FAILED)
    setSessionRescanning(true)
    renderProvider()

    await advance(2_000)
    expectFailure()

    // the same failure is fetched again until the session is up to date, but it is only announced once
    await advance(JAM_RESCAN_PROGRESS_INTERVAL * 3)
    expect(mocks.rescanInfoQueryFn.mock.calls.length).toBeGreaterThan(1)
    expectFailure()
    expect(mocks.toastError).toHaveBeenCalledOnce()
  })

  it('reports the reason if the session is updated before the rescan info is available (e.g. after an import)', async () => {
    mocks.rescanInfoQueryFn.mockResolvedValue(FAILED)
    setSessionRescanning(true)
    renderProvider()

    await advance(100)
    act(() => setSessionRescanning(false))
    expect(mocks.toastError).not.toHaveBeenCalled()

    await advance(2_000)
    expectFailure()
    expect(mocks.toastError).toHaveBeenCalledOnce()
  })

  it('does not report an error when a rescan finishes successfully', async () => {
    mocks.rescanInfoQueryFn.mockResolvedValueOnce(RUNNING).mockResolvedValue(FINISHED)
    renderProvider()

    startRescan()
    await advance(JAM_RESCAN_PROGRESS_INTERVAL + 4_000)

    expect(screen.getByTestId('rescanning')).toHaveTextContent('false')
    expect(screen.getByTestId('error')).toHaveTextContent('-')
    expect(mocks.toastError).not.toHaveBeenCalled()
  })

  it('clears the error when a new rescan is started and reports it again if that one fails too', async () => {
    mocks.rescanInfoQueryFn.mockResolvedValue(FAILED)
    renderProvider()

    startRescan()
    await advance(2_000)
    expectFailure()

    startRescan()
    expect(screen.getByTestId('error')).toHaveTextContent('-')
    expect(screen.getByTestId('rescanning')).toHaveTextContent('true')

    await advance(2_000)
    expectFailure()
    expect(mocks.toastError).toHaveBeenCalledTimes(2)
  })

  it('does not show the error of another wallet', async () => {
    mocks.rescanInfoQueryFn.mockResolvedValue(FAILED)
    const { switchWallet } = renderProvider()

    startRescan()
    await advance(2_000)
    expectFailure()

    switchWallet('other.jmdat')
    await advance(2_000)
    expect(screen.getByTestId('error')).toHaveTextContent('-')
    expect(mocks.toastError).toHaveBeenCalledOnce()
  })
})
