import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import type { SendFormValues } from '@/components/send/types'
import { paymentAttemptStore, usePaymentAttemptStore, type PaymentAttempt } from './paymentAttemptStore'

const STORAGE_KEY = 'jam-payment-attempt-store'

const paymentAttempt: PaymentAttempt = {
  createdAt: 1,
  utxosHashHex: 'hash',
  walletFileName: 'wallet.jmdat',
  data: { isCoinJoin: true } as SendFormValues,
}

describe('paymentAttemptStore', () => {
  beforeEach(() => {
    paymentAttemptStore.getState().clear()
    sessionStorage.clear()
  })

  it('replaces the payment attempt on update and removes it on clear', () => {
    expect(paymentAttemptStore.getState().state).toBeUndefined()

    paymentAttemptStore.getState().update(paymentAttempt)
    expect(paymentAttemptStore.getState().state).toEqual(paymentAttempt)

    const outcome = { running: false, status: 'complete' }
    paymentAttemptStore.getState().update({ ...paymentAttempt, createdAt: 2, outcome })
    expect(paymentAttemptStore.getState().state).toEqual({ ...paymentAttempt, createdAt: 2, outcome })

    paymentAttemptStore.getState().clear()
    expect(paymentAttemptStore.getState().state).toBeUndefined()
  })

  it('persists the payment attempt in the session storage', () => {
    paymentAttemptStore.getState().update(paymentAttempt)

    expect(JSON.parse(sessionStorage.getItem(STORAGE_KEY)!)).toEqual({
      state: { state: paymentAttempt },
      version: 0,
    })
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull()
  })

  it('restores a persisted payment attempt, e.g. after a page reload', async () => {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ state: { state: paymentAttempt }, version: 0 }))

    await paymentAttemptStore.persist.rehydrate()

    expect(paymentAttemptStore.getState().state).toEqual(paymentAttempt)
  })
})

describe('usePaymentAttemptStore', () => {
  beforeEach(() => {
    sessionStorage.clear()
    paymentAttemptStore.getState().clear()
  })

  it('selects from the payment attempt store and follows its changes', () => {
    const { result } = renderHook(() => usePaymentAttemptStore((store) => store.state))
    expect(result.current).toBeUndefined()

    act(() => paymentAttemptStore.getState().update(paymentAttempt))
    expect(result.current).toEqual(paymentAttempt)

    act(() => paymentAttemptStore.getState().clear())
    expect(result.current).toBeUndefined()
  })
})
