import { describe, expect, it } from 'vitest'
import { toMakerInfo, toWalletSessionInfo } from './sessionDomainInfo'

const OFFER = {
  oid: 0,
  ordertype: 'sw0absoffer',
  minsize: 100_000,
  maxsize: 166_566,
  txfee: 0,
  cjfee: '250',
}

describe('toMakerInfo', () => {
  it('reports a running maker with its nickname and offers', () => {
    expect(toMakerInfo({ maker_running: true, nickname: 'J5test', offer_list: [OFFER] })).toEqual({
      running: true,
      nickname: 'J5test',
      offers: [OFFER],
    })
  })

  it('reports no maker, nickname or offers for null values', () => {
    expect(toMakerInfo({ maker_running: false, nickname: null, offer_list: null })).toEqual({
      running: false,
      nickname: undefined,
      offers: [],
    })
  })

  it('reports no maker before the first session response', () => {
    expect(toMakerInfo(undefined)).toEqual({ running: false, nickname: undefined, offers: [] })
  })
})

describe('toWalletSessionInfo', () => {
  it('reports a session that is not loaded yet', () => {
    expect(toWalletSessionInfo(undefined)).toEqual({ loaded: false, active: false, walletFileName: undefined })
  })

  it('reports the wallet file name of an active session', () => {
    expect(toWalletSessionInfo({ session: true, wallet_name: 'Satoshi.jmdat' })).toEqual({
      loaded: true,
      active: true,
      walletFileName: 'Satoshi.jmdat',
    })
  })

  it('reports no wallet file name for an invalid wallet name', () => {
    expect(toWalletSessionInfo({ session: true, wallet_name: 'Satoshi' })).toEqual({
      loaded: true,
      active: true,
      walletFileName: undefined,
    })
  })

  it('reports no wallet file name without an active session', () => {
    expect(toWalletSessionInfo({ session: false, wallet_name: 'Satoshi.jmdat' })).toEqual({
      loaded: true,
      active: false,
      walletFileName: undefined,
    })
  })
})
