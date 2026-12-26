import { createContext, useContext } from 'react'
import type { SessionResponse, TakerStatusResponse } from '@joinmarket-webui/joinmarket-api-ts/jm'
import type { TakerStatusInfo } from '@/lib/takerStatus'
import type { WalletFileName } from '@/lib/utils'
import type { PaymentAttempt } from '@/store/paymentAttemptStore'
import type { Factor } from '@/types/global'

export interface RescanInfo {
  rescanning: boolean
  progress?: Factor
  progressInPercentage?: string
}

export interface TakerInfo {
  running: boolean
  status: TakerStatusInfo
  __raw?: TakerStatusResponse
  currentPaymentAttempt?: PaymentAttempt
}

export interface SchedulerInfo {
  running: boolean
}

export type MakerOffer = NonNullable<SessionResponse['offer_list']>[number]

export interface MakerInfo {
  running: boolean
  nickname?: string
  offers: MakerOffer[]
}

export interface WalletSessionInfo {
  // whether the session was loaded at least once
  loaded: boolean
  // whether a wallet is unlocked in the backend
  active: boolean
  walletFileName?: WalletFileName
}

interface JamSessionInfoContextType {
  blockHeight?: number
  takerInfo: TakerInfo
  schedulerInfo: SchedulerInfo
  rescanInfo: RescanInfo
  makerInfo: MakerInfo
  walletSessionInfo: WalletSessionInfo
  setCurrentPaymentAttempt: (val: PaymentAttempt) => void
  clearCurrentPaymentAttempt: () => void
}

export const JamSessionInfoContext = createContext<JamSessionInfoContextType | undefined>(undefined)

export const useJamSessionInfoContext = () => {
  const context = useContext(JamSessionInfoContext)
  if (context === undefined) {
    throw new Error('useJamSessionInfoContext must be used within a JamSessionInfoContextProvider')
  }
  return context
}

export const useRescanStatus = () => {
  const { rescanInfo } = useJamSessionInfoContext()
  return { rescanInfo }
}

export const useWalletSessionInfo = () => {
  const { walletSessionInfo } = useJamSessionInfoContext()
  return walletSessionInfo
}

export const useCurrentBlockHeight = () => {
  const { blockHeight } = useJamSessionInfoContext()
  return { currentBlockHeight: blockHeight }
}
