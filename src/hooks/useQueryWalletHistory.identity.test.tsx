import type { PropsWithChildren } from 'react'
import { createClient } from '@joinmarket-webui/joinmarket-api-ts'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { WalletFileName } from '@/lib/utils'
import { useQueryWalletHistory } from './useQueryWalletHistory'

const client = createClient({ baseUrl: 'http://localhost/api/v1' })

vi.mock('@/hooks/useApiClient', () => ({
  useApiClient: () => client,
}))

vi.mock('@/context/JamSessionInfoContext', () => ({
  useRawJmSession: () => ({ jmSession: { session: true } }),
}))

vi.mock('@/constants/debugFeatures', () => ({
  isDevMode: () => false,
}))

const createDeferred = <T,>() => {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise
    reject = rejectPromise
  })
  return { promise, resolve, reject }
}

const makeHistoryResponse = (txid: string, count = 1) =>
  Response.json({
    history: Array.from({ length: count }, (_, index) => ({
      txid: count === 1 ? txid : `${txid}_${index}`,
      timestamp: '2026-11-01T10:00:00Z',
    })),
  })

const parseWalletFromRequest = (request: Request) => {
  const pathname = new URL(request.url).pathname
  const match = /\/wallet\/([^/]+)\/history$/.exec(pathname)
  return match ? decodeURIComponent(match[1]) : undefined
}

describe('useQueryWalletHistory (wallet identity isolation)', () => {
  const cleanupCallbacks: Array<() => void> = []

  afterEach(() => {
    while (cleanupCallbacks.length > 0) {
      cleanupCallbacks.pop()?.()
    }
    vi.unstubAllGlobals()
  })

  const setupTest = () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const wrapper = ({ children }: PropsWithChildren) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    )
    cleanupCallbacks.push(() => {
      queryClient.clear()
    })
    return { queryClient, wrapper }
  }

  it('does not expose wallet A rows as placeholder data when switching to uncached wallet B', async () => {
    const walletBDeferred = createDeferred<Response>()
    cleanupCallbacks.push(() => walletBDeferred.resolve(makeHistoryResponse('wallet_b_tx')))

    const fetchMock = vi.fn(async (request: Request) => {
      const wallet = parseWalletFromRequest(request)
      if (wallet === 'wallet_a.jmdat') {
        return makeHistoryResponse('wallet_a_tx')
      }
      if (wallet === 'wallet_b.jmdat') {
        return await walletBDeferred.promise
      }
      throw new Error(`Unexpected wallet request: ${wallet}`)
    })
    vi.stubGlobal('fetch', fetchMock)

    const { wrapper } = setupTest()
    const { result, rerender, unmount } = renderHook(
      ({ walletFileName }: { walletFileName: WalletFileName }) => useQueryWalletHistory({ walletFileName, limit: 10 }),
      {
        wrapper,
        initialProps: { walletFileName: 'wallet_a.jmdat' as WalletFileName },
      },
    )
    cleanupCallbacks.push(unmount)

    await waitFor(() => expect(result.current.history).toHaveLength(1))
    expect(result.current.history[0]?.txid).toBe('wallet_a_tx')

    rerender({ walletFileName: 'wallet_b.jmdat' as WalletFileName })

    await waitFor(() => expect(result.current.queryResult.isFetching).toBe(true))
    expect(result.current.history).toEqual([])
    expect(result.current.queryResult.data?.history).toBeUndefined()
    expect(result.current.queryResult.isPlaceholderData).toBe(false)

    walletBDeferred.resolve(makeHistoryResponse('wallet_b_tx'))

    await waitFor(() => expect(result.current.history[0]?.txid).toBe('wallet_b_tx'))
    expect(result.current.history).toHaveLength(1)
  })

  it('displays cached wallet B data immediately without substituting wallet A data', async () => {
    const walletBRefreshDeferred = createDeferred<Response>()
    cleanupCallbacks.push(() => walletBRefreshDeferred.resolve(makeHistoryResponse('wallet_b_tx')))

    let walletBRequests = 0
    const fetchMock = vi.fn(async (request: Request) => {
      const wallet = parseWalletFromRequest(request)
      if (wallet === 'wallet_a.jmdat') {
        return makeHistoryResponse('wallet_a_tx')
      }
      if (wallet === 'wallet_b.jmdat') {
        walletBRequests += 1
        if (walletBRequests === 1) {
          return makeHistoryResponse('wallet_b_tx')
        }
        return await walletBRefreshDeferred.promise
      }
      throw new Error(`Unexpected wallet request: ${wallet}`)
    })
    vi.stubGlobal('fetch', fetchMock)

    const { wrapper } = setupTest()
    const { result, rerender, unmount } = renderHook(
      ({ walletFileName }: { walletFileName: WalletFileName }) => useQueryWalletHistory({ walletFileName, limit: 10 }),
      {
        wrapper,
        initialProps: { walletFileName: 'wallet_b.jmdat' as WalletFileName },
      },
    )
    cleanupCallbacks.push(unmount)

    await waitFor(() => expect(result.current.history[0]?.txid).toBe('wallet_b_tx'))

    rerender({ walletFileName: 'wallet_a.jmdat' as WalletFileName })
    await waitFor(() => expect(result.current.history[0]?.txid).toBe('wallet_a_tx'))

    rerender({ walletFileName: 'wallet_b.jmdat' as WalletFileName })

    expect(result.current.history[0]?.txid).toBe('wallet_b_tx')
    expect(result.current.queryResult.isPlaceholderData).toBe(false)
  })

  it('retains existing rows when changing limit for the same wallet', async () => {
    const secondPageDeferred = createDeferred<Response>()
    cleanupCallbacks.push(() => secondPageDeferred.resolve(makeHistoryResponse('wallet_a_tx', 20)))

    const fetchMock = vi.fn(async (request: Request) => {
      const limit = Number(new URL(request.url).searchParams.get('limit'))
      if (limit > 10) {
        return await secondPageDeferred.promise
      }
      return makeHistoryResponse('wallet_a_tx', limit)
    })
    vi.stubGlobal('fetch', fetchMock)

    const { wrapper } = setupTest()
    const { result, rerender, unmount } = renderHook(
      ({ limit }: { limit: number }) =>
        useQueryWalletHistory({ walletFileName: 'wallet_a.jmdat' as WalletFileName, limit }),
      {
        wrapper,
        initialProps: { limit: 10 },
      },
    )
    cleanupCallbacks.push(unmount)

    await waitFor(() => expect(result.current.history).toHaveLength(10))

    rerender({ limit: 20 })

    await waitFor(() => expect(result.current.queryResult.isFetching).toBe(true))
    expect(result.current.history).toHaveLength(10)
    expect(result.current.queryResult.isPlaceholderData).toBe(true)

    secondPageDeferred.resolve(makeHistoryResponse('wallet_a_tx', 20))

    await waitFor(() => expect(result.current.history).toHaveLength(20))
    expect(result.current.queryResult.isPlaceholderData).toBe(false)
  })

  it('does not let a late wallet A response replace wallet B rows', async () => {
    const walletADeferred = createDeferred<Response>()
    cleanupCallbacks.push(() => walletADeferred.resolve(makeHistoryResponse('wallet_a_tx')))

    const fetchMock = vi.fn(async (request: Request) => {
      const wallet = parseWalletFromRequest(request)
      if (wallet === 'wallet_a.jmdat') {
        return await walletADeferred.promise
      }
      if (wallet === 'wallet_b.jmdat') {
        return makeHistoryResponse('wallet_b_tx')
      }
      throw new Error(`Unexpected wallet request: ${wallet}`)
    })
    vi.stubGlobal('fetch', fetchMock)

    const { wrapper } = setupTest()
    const { result, rerender, unmount } = renderHook(
      ({ walletFileName }: { walletFileName: WalletFileName }) => useQueryWalletHistory({ walletFileName, limit: 10 }),
      {
        wrapper,
        initialProps: { walletFileName: 'wallet_a.jmdat' as WalletFileName },
      },
    )
    cleanupCallbacks.push(unmount)

    await waitFor(() => expect(result.current.queryResult.isFetching).toBe(true))

    rerender({ walletFileName: 'wallet_b.jmdat' as WalletFileName })
    await waitFor(() => expect(result.current.history[0]?.txid).toBe('wallet_b_tx'))

    walletADeferred.resolve(makeHistoryResponse('wallet_a_tx'))
    await Promise.resolve()

    expect(result.current.history).toHaveLength(1)
    expect(result.current.history[0]?.txid).toBe('wallet_b_tx')
  })

  it('does not restore wallet A rows when wallet B request fails', async () => {
    const fetchMock = vi.fn((request: Request) => {
      const wallet = parseWalletFromRequest(request)
      if (wallet === 'wallet_a.jmdat') {
        return Promise.resolve(makeHistoryResponse('wallet_a_tx'))
      }
      if (wallet === 'wallet_b.jmdat') {
        return Promise.resolve(Response.json({ message: 'Failed to load history' }, { status: 500 }))
      }
      return Promise.reject(new Error(`Unexpected wallet request: ${wallet}`))
    })
    vi.stubGlobal('fetch', fetchMock)

    const { wrapper } = setupTest()
    const { result, rerender, unmount } = renderHook(
      ({ walletFileName }: { walletFileName: WalletFileName }) => useQueryWalletHistory({ walletFileName, limit: 10 }),
      {
        wrapper,
        initialProps: { walletFileName: 'wallet_a.jmdat' as WalletFileName },
      },
    )
    cleanupCallbacks.push(unmount)

    await waitFor(() => expect(result.current.history[0]?.txid).toBe('wallet_a_tx'))

    rerender({ walletFileName: 'wallet_b.jmdat' as WalletFileName })

    await waitFor(() => expect(result.current.queryResult.isError).toBe(true))
    expect(result.current.history).toEqual([])
    expect(result.current.queryResult.data?.history).toBeUndefined()
  })
})
