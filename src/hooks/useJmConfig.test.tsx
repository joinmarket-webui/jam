import { StrictMode, useEffect, useState, type PropsWithChildren } from 'react'
import { CancelledError, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ConfigKey } from '@/constants/jm'
import { jmConfigQueryOptions, useJmConfig } from './useJmConfig'

const mocks = vi.hoisted(() => ({
  configget: vi.fn(),
}))

vi.mock('@joinmarket-webui/joinmarket-api-ts/jm', () => ({
  configget: mocks.configget,
}))

vi.mock('@/hooks/useApiClient', () => ({
  useApiClient: () => ({}),
}))

const txFeesKey: ConfigKey = { section: 'POLICY', field: 'tx_fees' }
const minimumMakersKey: ConfigKey = { section: 'POLICY', field: 'minimum_makers' }

const configResponse = (configvalue: string) => ({ data: { configvalue } })

const deferredConfigResponse = () => {
  let resolve!: (configvalue: string) => void
  const promise = new Promise<{ data: { configvalue: string } }>((done) => {
    resolve = (configvalue) => done(configResponse(configvalue))
  })
  return { promise, resolve }
}

let queryClient: QueryClient

const wrapper = ({ children }: PropsWithChildren) => (
  <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
)

const strictWrapper = ({ children }: PropsWithChildren) => (
  <StrictMode>
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  </StrictMode>
)

const cachedConfigValue = (key: ConfigKey, walletFileName: `${string}.jmdat` = 'wallet.jmdat') =>
  queryClient.getQueryData(
    jmConfigQueryOptions({ client: {} as Parameters<typeof jmConfigQueryOptions>[0]['client'], walletFileName, key })
      .queryKey,
  ) ?? null

const renderUseJmConfig = (walletFileName: `${string}.jmdat` = 'wallet.jmdat') =>
  renderHook(() => useJmConfig({ walletFileName }), { wrapper })

describe('useJmConfig', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    queryClient = new QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } })
    mocks.configget.mockResolvedValue(configResponse('3'))
  })

  it('fetches config values and keeps them in the query cache', async () => {
    const { result } = renderUseJmConfig()

    await act(async () => {
      await expect(result.current.refetch(txFeesKey)).resolves.toEqual({ key: txFeesKey, value: '3' })
    })

    expect(mocks.configget).toHaveBeenCalledWith(
      expect.objectContaining({
        path: { walletname: 'wallet.jmdat' },
        body: { section: 'POLICY', field: 'tx_fees' },
      }),
    )
    expect(cachedConfigValue(txFeesKey)).toEqual({ key: txFeesKey, value: '3' })
  })

  it('reports an empty config value as null', async () => {
    mocks.configget.mockResolvedValueOnce(configResponse(''))
    const { result } = renderUseJmConfig()

    await act(async () => {
      await expect(result.current.refetch(txFeesKey)).resolves.toEqual({ key: txFeesKey, value: null })
    })
  })

  it('reuses cached config values before fetching from the API', async () => {
    const { result } = renderUseJmConfig()

    await act(async () => {
      await result.current.fetchIfMissing(txFeesKey)
      await expect(result.current.fetchIfMissing(txFeesKey)).resolves.toEqual({ key: txFeesKey, value: '3' })
    })

    expect(mocks.configget).toHaveBeenCalledTimes(1)
  })

  it('refetches a value even if it is cached', async () => {
    mocks.configget.mockResolvedValueOnce(configResponse('3')).mockResolvedValueOnce(configResponse('5'))
    const { result } = renderUseJmConfig()

    await act(async () => {
      await result.current.fetchIfMissing(txFeesKey)
      await expect(result.current.refetch(txFeesKey)).resolves.toEqual({ key: txFeesKey, value: '5' })
    })

    expect(mocks.configget).toHaveBeenCalledTimes(2)
    expect(cachedConfigValue(txFeesKey)?.value).toBe('5')
  })

  it('does not share config values between wallets', async () => {
    const { result: first } = renderUseJmConfig('first.jmdat')

    await act(async () => {
      await first.current.refetch(txFeesKey)
    })

    expect(cachedConfigValue(txFeesKey, 'first.jmdat')?.value).toBe('3')
    expect(cachedConfigValue(txFeesKey, 'second.jmdat')).toBeNull()
  })

  it('cancels a running request when the value is refetched, so the newer response wins', async () => {
    const older = deferredConfigResponse()
    const newer = deferredConfigResponse()
    mocks.configget.mockReturnValueOnce(older.promise).mockReturnValueOnce(newer.promise)
    const { result } = renderUseJmConfig()

    let olderRefetch: Promise<unknown> = Promise.resolve()
    let newerRefetch: Promise<unknown> = Promise.resolve()
    await act(async () => {
      olderRefetch = result.current.refetch(txFeesKey)
      const olderRejected = expect(olderRefetch).rejects.toBeInstanceOf(CancelledError)
      // the older request is running (e.g. it started before new values have been saved)
      await vi.waitFor(() => expect(mocks.configget).toHaveBeenCalledTimes(1))
      newerRefetch = result.current.refetch(txFeesKey)
      await olderRejected
    })

    await act(async () => {
      newer.resolve('8')
      await expect(newerRefetch).resolves.toEqual({ key: txFeesKey, value: '8' })
      older.resolve('2')
      await older.promise
    })

    expect(mocks.configget).toHaveBeenCalledTimes(2)
    expect(cachedConfigValue(txFeesKey)?.value).toBe('8')
  })

  it('discards a pending response once the query cache has been cleared (e.g. on logout)', async () => {
    const pendingResponse = deferredConfigResponse()
    mocks.configget.mockReturnValueOnce(pendingResponse.promise)
    const { result } = renderUseJmConfig()

    let pending: Promise<unknown> = Promise.resolve()
    act(() => {
      pending = result.current.refetch(txFeesKey)
    })
    await act(async () => {
      // the request has to be sent before the cache is cleared
      await vi.waitFor(() => expect(mocks.configget).toHaveBeenCalledTimes(1))
      const rejected = expect(pending).rejects.toBeInstanceOf(CancelledError)
      queryClient.clear()
      pendingResponse.resolve('2')
      await rejected
    })

    expect(cachedConfigValue(txFeesKey)).toBeNull()
  })

  it('fetches different values concurrently', async () => {
    const first = deferredConfigResponse()
    const second = deferredConfigResponse()
    mocks.configget.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
    const { result } = renderUseJmConfig()

    await act(async () => {
      const a = result.current.refetch(txFeesKey)
      const b = result.current.refetch(minimumMakersKey)
      second.resolve('8')
      await b
      first.resolve('3')
      await a
    })

    expect(cachedConfigValue(txFeesKey)?.value).toBe('3')
    expect(cachedConfigValue(minimumMakersKey)?.value).toBe('8')
  })

  it('loads minimum makers during StrictMode effect replay', async () => {
    const response = deferredConfigResponse()
    mocks.configget.mockReturnValueOnce(response.promise)
    const { result } = renderHook(
      () => {
        const { fetchIfMissing } = useJmConfig({ walletFileName: 'wallet.jmdat' })
        const [minimumMakers, setMinimumMakers] = useState(4)
        useEffect(() => {
          let active = true
          void fetchIfMissing(minimumMakersKey)
            .then(({ value }) => {
              if (active) setMinimumMakers(Number(value))
            })
            .catch(() => {})
          return () => {
            active = false
          }
        }, [fetchIfMissing])
        return minimumMakers
      },
      { wrapper: strictWrapper },
    )

    await act(async () => {
      response.resolve('2')
      await response.promise
    })

    expect(result.current).toBe(2)
    // the replayed effect reuses the running request
    expect(mocks.configget).toHaveBeenCalledTimes(1)
  })
})
