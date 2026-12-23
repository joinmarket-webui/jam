import type { LockWalletResponse } from '@joinmarket-webui/joinmarket-api-ts/jm'
import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { queryClient } from '@/lib/queryClient'
import { useLockWallet } from './useLockWallet'

const mocks = vi.hoisted(() => {
  let resolveLock: (value: LockWalletResponse) => void = () => {}
  let rejectLock: (reason: unknown) => void = () => {}
  const lock = vi.fn(
    () =>
      new Promise<LockWalletResponse>((resolve, reject) => {
        resolveLock = resolve
        rejectLock = reject
      }),
  )
  return {
    lock,
    resolveLock: (value: LockWalletResponse) => resolveLock(value),
    rejectLock: (reason: unknown) => rejectLock(reason),
  }
})

vi.mock('@joinmarket-webui/joinmarket-api-ts/jm', () => ({
  lockwallet: async () => ({ data: await mocks.lock() }),
}))

vi.mock('@/hooks/useApiClient', () => ({
  useApiClient: () => ({}),
}))

describe('useLockWallet', () => {
  beforeEach(() => {
    mocks.lock.mockClear()
  })

  afterEach(() => {
    queryClient.clear()
  })

  it('locks the wallet', async () => {
    const { result } = renderHook(() => useLockWallet({ walletFileName: 'wallet.jmdat' }))

    let locking: Promise<unknown> = Promise.resolve()
    act(() => {
      locking = result.current.mutateAsync()
    })
    await waitFor(() => expect(mocks.lock).toHaveBeenCalledTimes(1))

    mocks.resolveLock({ walletname: 'wallet.jmdat', already_locked: false })
    await expect(locking).resolves.toBeDefined()
  })

  it('reports a successful lock even if the query cache is cleared while locking', async () => {
    const { result } = renderHook(() => useLockWallet({ walletFileName: 'wallet.jmdat' }))

    let locking: Promise<unknown> = Promise.resolve()
    act(() => {
      locking = result.current.mutateAsync()
    })
    await waitFor(() => expect(mocks.lock).toHaveBeenCalledTimes(1))

    // a concurrent request answered with 401 (the backend revokes the token before it finished locking)
    // makes `unauthorizedResponseInterceptor` clear the query cache while the lock request is pending
    act(() => queryClient.clear())

    mocks.resolveLock({ walletname: 'wallet.jmdat', already_locked: false })
    await expect(locking).resolves.toBeDefined()
  })

  it('reports the error if locking fails', async () => {
    const { result } = renderHook(() => useLockWallet({ walletFileName: 'wallet.jmdat' }))

    let locking: Promise<unknown> = Promise.resolve()
    act(() => {
      locking = result.current.mutateAsync()
    })
    await waitFor(() => expect(mocks.lock).toHaveBeenCalledTimes(1))

    const lockError = { message: 'Wallet is busy' }
    mocks.rejectLock(lockError)
    await expect(locking).rejects.toBe(lockError)
  })
})
