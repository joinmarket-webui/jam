import { createContext, useContext } from 'react'
import type { SessionResponse, TakerStatusResponse } from '@joinmarket-webui/joinmarket-api-ts/jm'
import type { TakerStatusInfo } from '@/lib/takerStatus'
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

export interface MakerInfo {
  running: boolean
}

interface JamSessionInfoContextType {
  blockHeight?: number
  takerInfo: TakerInfo
  schedulerInfo: SchedulerInfo
  rescanInfo: RescanInfo
  makerInfo: MakerInfo
  jmSession?: SessionResponse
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

export const useCurrentBlockHeight = () => {
  const { blockHeight } = useJamSessionInfoContext()
  return { currentBlockHeight: blockHeight }
}

// TODO: The generic session response (`jmSession`) is a temporary abstraction.
// It should eventually be replaced with custom, domain-specific structures
// (e.g. TakerInfo, MakerInfo, RescanInfo, etc.) and this hook removed.
export const useRawJmSession = () => {
  const { jmSession } = useJamSessionInfoContext()
  return { jmSession }
}
