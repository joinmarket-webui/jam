import { renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useQueryDisplayWallet } from './useQueryDisplayWallet'

const walletSession = vi.hoisted(() => ({ active: true }))

const queryMock = vi.fn<(options: unknown) => unknown>()

vi.mock('@tanstack/react-query', () => ({
  useQuery: (options: unknown) => queryMock(options),
}))

vi.mock('@/context/JamSessionInfoContext', () => ({
  useWalletSessionInfo: () => ({ loaded: true, active: walletSession.active }),
}))

vi.mock('@/hooks/useApiClient', () => ({
  useApiClient: () => ({}),
}))

vi.mock('@/constants/debugFeatures', () => ({
  isDevMode: () => false,
}))

vi.mock('@/lib/queryClient', () => ({
  withQueryDelay: (function_: unknown) => function_,
}))

vi.mock('@joinmarket-webui/joinmarket-api-ts/@tanstack/react-query', () => ({
  displaywalletOptions: () => ({ queryKey: ['display'], queryFn: vi.fn() }),
}))

describe('useQueryDisplayWallet', () => {
  afterEach(() => {
    walletSession.active = true
  })

  it('returns the wallet info of the response', () => {
    queryMock.mockReturnValue({ data: { walletname: 'wallet.jmdat', walletinfo: { accounts: [] } } })

    const { result } = renderHook(() => useQueryDisplayWallet({ walletFileName: 'wallet.jmdat' }))

    expect(result.current.walletInfo).toEqual({ accounts: [] })
  })

  it('is enabled while the wallet session is active', () => {
    queryMock.mockImplementation((options) => options)

    const { result } = renderHook(() => useQueryDisplayWallet({ walletFileName: 'wallet.jmdat' }))

    expect((result.current.queryResult as { enabled?: boolean }).enabled).toBe(true)
  })

  it('is not enabled while the wallet session is not active', () => {
    queryMock.mockImplementation((options) => options)
    walletSession.active = false

    const { result } = renderHook(() => useQueryDisplayWallet({ walletFileName: 'wallet.jmdat' }))

    expect((result.current.queryResult as { enabled?: boolean }).enabled).toBe(false)
  })
})
