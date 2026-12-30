import type { DirectSendResponse } from '@joinmarket-webui/joinmarket-api-ts/jm'
import { createStore, useStore } from 'zustand'
import { persist, createJSONStorage } from 'zustand/middleware'

export type TxId = NonNullable<DirectSendResponse['txinfo']['txid']>
export type JmTxInfo = Omit<DirectSendResponse['txinfo'], 'txid'> & {
  txid: TxId
}

export type JmTxInfos = {
  [key: TxId]: {
    data: JmTxInfo
    insertedAt: number
    updatedAt: number
  }
}

interface JmTxStoreState {
  state: JmTxInfos
  get: (txid: TxId) => JmTxInfo | undefined
  add: (val: JmTxInfo) => void
}

export const jmTxStore = createStore<JmTxStoreState>()(
  persist(
    (set, get) => ({
      state: {},
      get: (txid) => get().state[txid]?.data,
      add: (data) =>
        set((state) => {
          const now = Date.now()
          const copy = { ...state.state }
          copy[data.txid] = {
            data,
            insertedAt: copy[data.txid]?.insertedAt || now,
            updatedAt: now,
          }
          return { state: copy }
        }),
    }),
    {
      name: 'jm-tx-store',
      storage: createJSONStorage(() => sessionStorage),
    },
  ),
)

export const useJmTxStore = <T>(selector: (store: JmTxStoreState) => T): T => useStore(jmTxStore, selector)
