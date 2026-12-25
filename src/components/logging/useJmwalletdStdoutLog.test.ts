import { renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as JAM from '@/constants/jam'
import { authStore } from '@/store/authStore'
import { useJmwalletdStdoutLog } from './useJmwalletdStdoutLog'

type QueryOptions = {
  enabled?: boolean
  queryKey?: unknown
  queryFn?: (args: { queryKey: unknown; signal: AbortSignal }) => Promise<string>
  refetchInterval?: ((query: { state: { error?: unknown } }) => number | false) | number | false
}

const mocks = vi.hoisted(() => ({
  client: { id: 'api-client' },
  getlogsQueryFn: vi.fn(),
  queryOptions: undefined as QueryOptions | undefined,
  queryResult: {
    data: undefined as string | undefined,
    error: undefined as Error | undefined,
    isFetched: false,
    refetch: vi.fn(),
  },
}))

vi.mock('@tanstack/react-query', () => ({
  useQuery: vi.fn((options: QueryOptions) => {
    mocks.queryOptions = options
    return mocks.queryResult
  }),
}))

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, options?: { reason?: string }) => (options?.reason ? `${key}:${options.reason}` : key),
  }),
}))

vi.mock('@joinmarket-webui/joinmarket-api-ts/@tanstack/react-query', () => ({
  getlogsOptions: vi.fn((options: { client: unknown }) => ({
    queryKey: [{ _id: 'getlogs', ...options }],
    queryFn: mocks.getlogsQueryFn,
  })),
}))

vi.mock('@/hooks/useApiClient', () => ({
  useApiClient: () => mocks.client,
}))

describe('useJmwalletdStdoutLog', () => {
  beforeEach(() => {
    authStore.getState().clear()
    mocks.queryOptions = undefined
    mocks.queryResult.data = undefined
    mocks.queryResult.error = undefined
    mocks.queryResult.isFetched = false
    mocks.queryResult.refetch.mockReset()
    mocks.getlogsQueryFn.mockReset()
  })

  it('reports missing authentication as an initialized alert state', () => {
    const { result } = renderHook(() => useJmwalletdStdoutLog())

    expect(result.current.fileName).toBe('jmwalletd_stdout.log')
    expect(result.current.isInitialized).toBe(true)
    expect(result.current.alert).toEqual({
      variant: 'destructive',
      message: 'logs.error_no_auth_token',
    })
    expect(mocks.queryOptions?.enabled).toBe(false)
    expect(result.current.canRetry).toBe(false)
  })

  it('fetches logs from the joinmarket-ng logs endpoint', async () => {
    authStore.getState().update({
      auth: {
        token: 'token',
        refresh_token: 'refresh',
        expiresAt: Date.now() + 1_800_000,
      },
    })
    mocks.getlogsQueryFn.mockResolvedValue('log body')

    const { result } = renderHook(() => useJmwalletdStdoutLog())

    expect(mocks.queryOptions?.enabled).toBe(true)
    expect(mocks.queryOptions?.queryKey).toEqual([{ _id: 'getlogs', client: mocks.client }])
    await expect(
      mocks.queryOptions?.queryFn?.({ queryKey: mocks.queryOptions.queryKey, signal: new AbortController().signal }),
    ).resolves.toBe('log body')

    await result.current.refresh()

    expect(mocks.getlogsQueryFn).toHaveBeenCalledTimes(1)
    expect(mocks.queryResult.refetch).toHaveBeenCalled()
  })

  it('converts query errors into warning alerts', () => {
    authStore.getState().update({
      auth: {
        token: 'token',
        refresh_token: 'refresh',
        expiresAt: Date.now() + 1_800_000,
      },
    })
    mocks.queryResult.error = new Error('disk unavailable')
    mocks.queryResult.isFetched = true

    const { result } = renderHook(() => useJmwalletdStdoutLog())

    expect(result.current.alert).toEqual({
      variant: 'warning',
      message: 'logs.error_loading_logs_failed:disk unavailable',
    })
    expect(result.current.canRetry).toBe(true)
  })

  it('stays idle when explicitly disabled', async () => {
    authStore.getState().update({
      auth: {
        token: 'token',
        refresh_token: 'refresh',
        expiresAt: Date.now() + 1_800_000,
      },
    })

    const { result } = renderHook(() => useJmwalletdStdoutLog({ enabled: false }))

    expect(result.current.alert).toBeUndefined()
    expect(result.current.isInitialized).toBe(false)
    await result.current.refresh()
    expect(mocks.queryResult.refetch).not.toHaveBeenCalled()
  })

  it('disables auto-reloading polling by default', () => {
    authStore.getState().update({
      auth: {
        token: 'token',
        refresh_token: 'refresh',
        expiresAt: Date.now() + 1_800_000,
      },
    })

    renderHook(() => useJmwalletdStdoutLog())

    const refetchInterval = mocks.queryOptions?.refetchInterval
    expect(typeof refetchInterval).toBe('function')
    if (typeof refetchInterval === 'function') {
      expect(refetchInterval({ state: { error: undefined } })).toBe(false)
    }
  })

  it('enables auto-follow polling when enableAutoFollow is true', () => {
    authStore.getState().update({
      auth: {
        token: 'token',
        refresh_token: 'refresh',
        expiresAt: Date.now() + 1_800_000,
      },
    })

    renderHook(() => useJmwalletdStdoutLog({ enableAutoFollow: true }))

    const refetchInterval = mocks.queryOptions?.refetchInterval
    expect(typeof refetchInterval).toBe('function')
    if (typeof refetchInterval !== 'function') {
      return
    }

    expect(refetchInterval({ state: { error: undefined } })).toBe(JAM.JMWALLETD_LOGS_POLLING_INTERVAL)
    expect(refetchInterval({ state: { error: new Error('err') } })).toBe(false)
  })
})
