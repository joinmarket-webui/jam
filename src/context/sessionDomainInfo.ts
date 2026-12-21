import type { SessionResponse } from '@joinmarket-webui/joinmarket-api-ts/jm'
import { isWalletFileName } from '@/lib/utils'
import type { MakerInfo, WalletSessionInfo } from './JamSessionInfoContext'

/**
 * Map the maker related fields of a session response to the maker info of the session context.
 */
export const toMakerInfo = ({
  maker_running,
  nickname,
  offer_list,
}: Pick<SessionResponse, 'maker_running' | 'nickname' | 'offer_list'>): MakerInfo => ({
  running: maker_running === true,
  nickname: nickname ?? undefined,
  offers: offer_list ?? [],
})

/**
 * Map a session response, or none while it is not loaded yet, to the wallet session info of the session context.
 */
export const toWalletSessionInfo = (
  session: Pick<SessionResponse, 'session' | 'wallet_name'> | undefined,
): WalletSessionInfo => {
  const active = session?.session === true
  const walletName = session?.wallet_name
  return {
    loaded: session !== undefined,
    active,
    walletFileName: active && walletName !== undefined && isWalletFileName(walletName) ? walletName : undefined,
  }
}
