import { createElement, type PropsWithChildren } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { FEE_CONFIG_KEYS, type ConfigKey } from '@/constants/jm'
import { TX_FEE_UNITS } from '@/lib/feeConfig'
import { useFeeConfigValidation } from './useFeeConfigValidation'

const mocks = vi.hoisted(() => ({
  configget: vi.fn(),
}))

vi.mock('@joinmarket-webui/joinmarket-api-ts/jm', () => ({
  configget: mocks.configget,
}))

vi.mock('@/hooks/useApiClient', () => ({
  useApiClient: () => ({}),
}))

const completeConfig: Record<string, string> = {
  max_cj_fee_abs: '1500',
  max_cj_fee_rel: '0.00025',
  tx_fees: '2500',
  tx_fees_factor: '0.2',
  max_sweep_fee_change: '0.8',
}

const respondWith =
  (config: Record<string, string>) =>
  ({ body }: { body: ConfigKey }) =>
    Object.hasOwn(config, body.field)
      ? Promise.resolve({ data: { configvalue: config[body.field] } })
      : Promise.reject(new Error(`no value for ${body.field}`))

const deferred = () => {
  let resolve!: () => void
  const promise = new Promise<void>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

let queryClient: QueryClient

const wrapper = ({ children }: PropsWithChildren) =>
  createElement(QueryClientProvider, { client: queryClient }, children)

const renderUseFeeConfigValidation = (forceFeeConfigMissing = false) =>
  renderHook(() => useFeeConfigValidation({ walletFileName: 'Satoshi.jmdat', forceFeeConfigMissing }), { wrapper })

describe('useFeeConfigValidation', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    queryClient = new QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } })
    mocks.configget.mockImplementation(respondWith(completeConfig))
  })

  it('loads the values by itself and maps them into Jam fee config values', async () => {
    const { result } = renderUseFeeConfigValidation()

    await waitFor(() => expect(result.current.isLoading).toBe(false))

    expect(mocks.configget).toHaveBeenCalledTimes(Object.keys(FEE_CONFIG_KEYS).length)
    expect(result.current.jmRawFeeConfigValues).toEqual(completeConfig)
    expect(result.current.feeConfigValues).toMatchObject({
      maxCjAbsoluteFee: 1500,
      maxCjRelativeFee: 0.00025,
      txFeeFactor: 0.2,
      maxSweepFeeChangeFactor: 0.8,
      txFee: {
        txFeeUnit: TX_FEE_UNITS.SATS_PER_VBYTE,
        txFeeInSatsPerVbyte: 2.5,
      },
    })
    expect(result.current.maxFeesConfigMissing).toBe(false)
  })

  it('reports values as loading and missing until they have been loaded', async () => {
    const responses = deferred()
    mocks.configget.mockImplementation(async (options: { body: ConfigKey }) => {
      await responses.promise
      return await respondWith(completeConfig)(options)
    })
    const { result } = renderUseFeeConfigValidation()

    await waitFor(() => expect(mocks.configget).toHaveBeenCalled())
    expect(result.current.isLoading).toBe(true)
    expect(result.current.isPending).toBe(true)
    expect(result.current.maxFeesConfigMissing).toBe(true)

    act(() => responses.resolve())
    await waitFor(() => expect(result.current.isLoading).toBe(false))
    expect(result.current.isPending).toBe(false)
    expect(result.current.maxFeesConfigMissing).toBe(false)
  })

  it('reports a refetch of loaded values as loading, but not as pending', async () => {
    const { result } = renderUseFeeConfigValidation()
    await waitFor(() => expect(result.current.isLoading).toBe(false))
    const responses = deferred()
    mocks.configget.mockImplementation(async (options: { body: ConfigKey }) => {
      await responses.promise
      return await respondWith(completeConfig)(options)
    })

    let refetching: Promise<unknown> | undefined
    act(() => {
      refetching = result.current.refetchAll()
    })

    await waitFor(() => expect(result.current.isLoading).toBe(true))
    expect(result.current.isPending).toBe(false)
    act(() => responses.resolve())
    await act(async () => {
      await refetching
    })
  })

  it('keeps the loaded values while no component uses them', async () => {
    const first = renderUseFeeConfigValidation()
    await waitFor(() => expect(first.result.current.isLoading).toBe(false))
    vi.useFakeTimers()
    try {
      first.unmount()
      // longer than the default gcTime of 5 minutes
      vi.advanceTimersByTime(60 * 60 * 1000)
    } finally {
      vi.useRealTimers()
    }

    const second = renderUseFeeConfigValidation()

    expect(second.result.current.feeConfigValues.maxCjAbsoluteFee).toBe(1500)
    expect(mocks.configget).toHaveBeenCalledTimes(Object.keys(FEE_CONFIG_KEYS).length)
  })

  it('does not load the values again for other components', async () => {
    const first = renderUseFeeConfigValidation()
    await waitFor(() => expect(first.result.current.isLoading).toBe(false))

    const second = renderUseFeeConfigValidation()

    expect(second.result.current.isLoading).toBe(false)
    expect(second.result.current.feeConfigValues.maxCjAbsoluteFee).toBe(1500)
    expect(mocks.configget).toHaveBeenCalledTimes(Object.keys(FEE_CONFIG_KEYS).length)
  })

  it('reports missing max fee config when values cannot be loaded', async () => {
    const { max_cj_fee_abs: _, ...withoutMaxAbsoluteFee } = completeConfig
    mocks.configget.mockImplementation(respondWith(withoutMaxAbsoluteFee))
    const { result } = renderUseFeeConfigValidation()

    await waitFor(() => expect(result.current.isLoading).toBe(false))

    expect(result.current.feeConfigValues.maxCjRelativeFee).toBe(0.00025)
    expect(result.current.feeConfigValues.maxCjAbsoluteFee).toBeUndefined()
    expect(result.current.maxFeesConfigMissing).toBe(true)
  })

  it('reports the error of a value that cannot be loaded', async () => {
    const { max_cj_fee_abs: _, ...withoutMaxAbsoluteFee } = completeConfig
    mocks.configget.mockImplementation(respondWith(withoutMaxAbsoluteFee))
    const { result } = renderUseFeeConfigValidation()

    await waitFor(() => expect(result.current.isLoading).toBe(false))

    expect(result.current.loadError).toEqual(new Error('no value for max_cj_fee_abs'))
  })

  it('reports an unset value as missing, not as a load error', async () => {
    mocks.configget.mockImplementation(respondWith({ ...completeConfig, max_cj_fee_abs: '' }))
    const { result } = renderUseFeeConfigValidation()

    await waitFor(() => expect(result.current.isLoading).toBe(false))

    expect(result.current.maxFeesConfigMissing).toBe(true)
    expect(result.current.loadError).toBeNull()
  })

  it('reports missing max fee config when forced', async () => {
    const { result } = renderUseFeeConfigValidation(true)

    await waitFor(() => expect(result.current.isLoading).toBe(false))

    expect(result.current.maxFeesConfigMissing).toBe(true)
  })

  it('refetches every fee config value, e.g. after they have been changed', async () => {
    const { result } = renderUseFeeConfigValidation()
    await waitFor(() => expect(result.current.isLoading).toBe(false))
    mocks.configget.mockClear()
    mocks.configget.mockImplementation(respondWith({ ...completeConfig, max_cj_fee_abs: '2000' }))

    await act(async () => {
      await result.current.refetchAll()
    })

    const feeConfigKeys = Object.values(FEE_CONFIG_KEYS)
    expect(mocks.configget.mock.calls.map(([{ body }]) => body as ConfigKey)).toEqual(feeConfigKeys)
    expect(result.current.feeConfigValues.maxCjAbsoluteFee).toBe(2000)
    expect(result.current.isLoading).toBe(false)
  })
})
