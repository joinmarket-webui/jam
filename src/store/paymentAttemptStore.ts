import type { TakerStatusResponse } from '@joinmarket-webui/joinmarket-api-ts/jm'
import { createStore, useStore } from 'zustand'
import { persist, createJSONStorage } from 'zustand/middleware'
import type { SendFormValues } from '@/components/send/types'
import type { WalletFileName } from '@/lib/utils'

export interface PaymentAttempt {
  createdAt: number
  utxosHashHex: string
  walletFileName: WalletFileName
  data: SendFormValues
  // the taker status as reported when the attempt ended, so it is not mixed up with a later run
  outcome?: TakerStatusResponse
}

export interface PaymentAttemptStoreState {
  state?: PaymentAttempt
  update: (val: PaymentAttempt) => void
  clear: () => void
}

export const paymentAttemptStore = createStore<PaymentAttemptStoreState>()(
  persist(
    (set) => ({
      state: undefined,
      update: (val) => set(() => ({ state: val })),
      clear: () => set({ state: undefined }),
    }),
    {
      name: 'jam-payment-attempt-store',
      storage: createJSONStorage(() => sessionStorage),
    },
  ),
)

// the selector must return a primitive or an existing reference (a new object or array on every call loops endlessly)
export const usePaymentAttemptStore = <T>(selector: (store: PaymentAttemptStoreState) => T): T =>
  useStore(paymentAttemptStore, selector)
