import { sha256 } from '@noble/hashes/sha2.js'
import { bytesToHex, concatBytes } from '@noble/hashes/utils.js'
import { Network } from 'bitcoin-address-validation'
import { describe, expect, it } from 'vitest'
import type { WalletInfoApiObject } from '@/hooks/useQueryDisplayWallet'
import type { Utxo } from '@/hooks/useQueryUtxos'
import {
  combinedUtxosHash,
  detectNetwork,
  toAccountSummary,
  toAddressSummary,
  toFidelityBondSummary,
  toJars,
} from './walletSummary'

const txid = (char: string) => char.repeat(64)
const regtestAddress = 'bcrt1qrnz0thqslhxu86th069r9j6y7ldkgs2tzgf5wx'
const otherRegtestAddress = 'bcrt1q6rz28mcfaxtmd6v789l9rrlrusdprr9pz3cppk'

type Account = NonNullable<WalletInfoApiObject['accounts']>[number]
type Entry = NonNullable<NonNullable<Account['branches']>[number]['entries']>[number]

const entry = (overrides: Partial<Entry>): Entry => ({
  hd_path: "m/84'/1'/0'/0/0",
  address: regtestAddress,
  amount: '0.00000000',
  status: 'new',
  ...overrides,
})

const account = (accountNumber: string, entries: Entry[] = []): Account => ({
  account: accountNumber,
  account_balance: '0.00000000',
  branches: [{ branch: `external addresses\tm/84'/1'/${accountNumber}'/0\ttpub`, balance: '0.00000000', entries }],
})

// far in the future and far in the past, so that the tests never depend on the current time
const LOCKED_UNTIL_SECONDS = 4_102_444_800 // 2100-01-01
const EXPIRED_SINCE_SECONDS = 1_000_000_000 // 2001-09-09
const fidelityBond = (lockedUntilSeconds: number, overrides: Partial<Utxo> = {}): Utxo =>
  utxo({ path: `m/84'/1'/0'/2/0:${lockedUntilSeconds}`, locktime: '2100-01-01 00:00:00', ...overrides })

const utxo = (overrides: Partial<Utxo>): Utxo => ({
  utxo: `${txid('a')}:0`,
  address: regtestAddress,
  path: "m/84'/1'/0'/0/0",
  label: '',
  value: 100_000,
  tries: 0,
  tries_remaining: 3,
  external: false,
  mixdepth: 0,
  confirmations: 6,
  frozen: false,
  locktime: undefined,
  ...overrides,
})

describe('toJars', () => {
  it('returns the five main jars, sorted, even without utxos', () => {
    expect(toJars([]).map((jar) => [jar.jarIndex, jar.name])).toEqual([
      [0, 'Apricot'],
      [1, 'Blueberry'],
      [2, 'Cherry'],
      [3, 'Date'],
      [4, 'Elderberry'],
    ])
  })

  it('adds an unknown jar for a utxo in mixdepth 7', () => {
    const jar = toJars([utxo({ mixdepth: 7 })]).at(-1)
    expect(jar).toMatchObject({ jarIndex: 7, name: 'Jar #7', color: '#808080' })
  })

  it('keeps the utxo order inside a jar', () => {
    const a = utxo({ utxo: `${txid('a')}:0`, mixdepth: 1 })
    const b = utxo({ utxo: `${txid('b')}:0`, mixdepth: 1 })
    expect(toJars([b, a])[1].utxos).toEqual([b, a])
  })
})

describe('detectNetwork', () => {
  it('returns null without addresses and utxos', () => {
    expect(detectNetwork({}, [])).toBeNull()
  })

  it('detects the network from an internal utxo address', () => {
    expect(detectNetwork({}, [utxo({})])).toBe(Network.regtest)
  })
})

describe('toAccountSummary', () => {
  it('returns an empty summary without accounts', () => {
    expect(toAccountSummary({})).toEqual({})
  })

  it('keys the accounts by jar index and splits the branch into type and derivation', () => {
    const summary = toAccountSummary({ accounts: [account('0'), account('3')] })

    expect(Object.keys(summary)).toEqual(['0', '3'])
    expect(summary[3].jarIndex).toBe(3)
    expect(summary[3].branches).toHaveLength(1)
    expect(summary[3].branches[0]).toMatchObject({ type: 'external addresses', derivation: "m/84'/1'/3'/0" })
  })

  it('skips an account without an account number', () => {
    const withoutNumber = { ...account('1'), account: undefined } as unknown as Account
    expect(toAccountSummary({ accounts: [withoutNumber, account('2')] })).not.toHaveProperty('1')
  })
})

describe('toAddressSummary', () => {
  it('reports every address with its jar, status and network', () => {
    const accountSummary = toAccountSummary({
      accounts: [account('0'), account('2', [entry({ address: regtestAddress, status: 'cj-out' })])],
    })

    const summary = toAddressSummary(accountSummary)

    expect(Object.keys(summary)).toEqual([regtestAddress])
    expect(summary[regtestAddress]).toMatchObject({
      jarIndex: 2,
      address: regtestAddress,
      status: 'cj-out',
      used: true,
      info: { network: Network.regtest },
    })
  })

  it.each(['new', 'reserved'])('reports an address with status %s as unused', (status) => {
    const summary = toAddressSummary(toAccountSummary({ accounts: [account('0', [entry({ status })])] }))
    expect(summary[regtestAddress].used).toBe(false)
  })

  it('skips an entry without a status', () => {
    const accountSummary = toAccountSummary({
      accounts: [account('0', [entry({ status: undefined }), entry({ address: otherRegtestAddress, status: 'used' })])],
    })
    expect(Object.keys(toAddressSummary(accountSummary))).toEqual([otherRegtestAddress])
  })
})

describe('toFidelityBondSummary', () => {
  it('reports no fidelity bonds for plain utxos', () => {
    expect(toFidelityBondSummary([utxo({})])).toEqual({ fbOutputs: [], numberOfUnfrozenFbOutputs: 0 })
  })

  it('lists locked bonds first, the largest first, then the expired ones', () => {
    const expired = fidelityBond(EXPIRED_SINCE_SECONDS, { utxo: `${txid('a')}:0`, value: 900_000 })
    const lockedSmall = fidelityBond(LOCKED_UNTIL_SECONDS, { utxo: `${txid('b')}:0`, value: 100_000 })
    const lockedLarge = fidelityBond(LOCKED_UNTIL_SECONDS, { utxo: `${txid('c')}:0`, value: 500_000 })

    const { fbOutputs } = toFidelityBondSummary([expired, lockedSmall, utxo({}), lockedLarge])

    expect(fbOutputs).toEqual([lockedLarge, lockedSmall, expired])
  })

  it('counts only the unfrozen bonds', () => {
    const summary = toFidelityBondSummary([
      fidelityBond(LOCKED_UNTIL_SECONDS, { utxo: `${txid('a')}:0`, frozen: true }),
      fidelityBond(LOCKED_UNTIL_SECONDS, { utxo: `${txid('b')}:0` }),
    ])
    expect(summary.numberOfUnfrozenFbOutputs).toBe(1)
  })
})

const hex = (utxos: Utxo[]) => bytesToHex(combinedUtxosHash(utxos))

describe('combinedUtxosHash', () => {
  it('hashes the concatenated transaction ids', () => {
    const expected = bytesToHex(sha256(concatBytes(new Uint8Array(32).fill(0xaa), new Uint8Array(32).fill(0xbb))))
    expect(hex([utxo({ utxo: `${txid('a')}:0` }), utxo({ utxo: `${txid('b')}:1` })])).toBe(expected)
  })

  it('ignores the output index but not the order', () => {
    const a = utxo({ utxo: `${txid('a')}:0` })
    const b = utxo({ utxo: `${txid('b')}:0` })
    expect(hex([a, b])).toBe(hex([a, utxo({ utxo: `${txid('b')}:5` })]))
    expect(hex([a, b])).not.toBe(hex([b, a]))
  })
})
