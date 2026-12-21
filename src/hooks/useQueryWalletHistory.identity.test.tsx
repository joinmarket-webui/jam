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
  useWalletSessionInfo: () => ({ loaded: true, active: true }),
}))

vi.mock('@/constants/debugFeatures', () => ({
  isDevMode: () => false,
}))

const createDeferred = <T,>() => {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((resolvePromise) => {
    resolve = resolvePromise
  })
  return { promise, resolve }
}

const makeHistoryResponse = (txid: string) =>
  Response.json({
    history: [
      {
        txid,
        timestamp: '2026-11-01T10:00:00Z',
      },
    ],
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

    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const wrapper = ({ children }: PropsWithChildren) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    )
    cleanupCallbacks.push(() => {
      queryClient.clear()
    })

    const { result, rerender, unmount } = renderHook(
      ({ walletFileName }: { walletFileName: WalletFileName }) => useQueryWalletHistory({ walletFileName, limit: 10 }),
      {
        wrapper,
        initialProps: { walletFileName: 'wallet_a.jmdat' },
      },
    )
    cleanupCallbacks.push(unmount)

    await waitFor(() => expect(result.current.history).toHaveLength(1))
    expect(result.current.history[0]?.txid).toBe('wallet_a_tx')

    rerender({ walletFileName: 'wallet_b.jmdat' })

    await waitFor(() => expect(result.current.queryResult.isFetching).toBe(true))
    expect(result.current.history).toEqual([])
    expect(result.current.queryResult.data?.history).toBeUndefined()
    expect(result.current.queryResult.isPlaceholderData).toBe(false)

    walletBDeferred.resolve(makeHistoryResponse('wallet_b_tx'))

    await waitFor(() => expect(result.current.history[0]?.txid).toBe('wallet_b_tx'))
    expect(result.current.history).toHaveLength(1)
  })
})
