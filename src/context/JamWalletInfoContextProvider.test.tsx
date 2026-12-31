import { sha256 } from '@noble/hashes/sha2.js'
import { bytesToHex, hexToBytes } from '@noble/hashes/utils.js'
import { useQuery } from '@tanstack/react-query'
import { act, render, screen, waitFor } from '@testing-library/react'
import { getAddressInfo, Network } from 'bitcoin-address-validation'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { WalletInfoApiObject } from '@/hooks/useQueryDisplayWallet'
import type { Utxo } from '@/hooks/useQueryUtxos'
import { useJamWalletInfoContext } from './JamWalletInfoContext'
import { JamWalletInfoContextProvider } from './JamWalletInfoContextProvider'

const mocks = vi.hoisted(() => ({
  utxos: [] as Utxo[],
  walletInfo: undefined as WalletInfoApiObject | undefined,
  utxosRefetch: vi.fn(),
  displayWalletRefetch: vi.fn(),
  waitQueryError: null as Error | null,
  isPending: false,
}))

vi.mock('bitcoin-address-validation', async (importOriginal) => {
  const actual = await importOriginal<typeof import('bitcoin-address-validation')>()
  return { ...actual, getAddressInfo: vi.fn(actual.getAddressInfo) }
})

vi.mock('@tanstack/react-query', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@tanstack/react-query')>()
  return {
    ...actual,
    useMutation: vi.fn(
      (options: { mutationFn?: (variables?: { delayBefore?: number; signal?: AbortSignal }) => Promise<unknown> }) => ({
        isPending: false,
        mutateAsync: options.mutationFn,
      }),
    ),
    useQuery: vi.fn(() => ({
      error: mocks.waitQueryError,
    })),
  }
})

vi.mock('@/hooks/useQueryUtxos', () => ({
  useQueryUtxos: () => ({
    utxos: mocks.utxos,
    queryResult: {
      data: { utxos: mocks.utxos },
      error: null,
      isFetching: false,
      isLoading: false,
      isPending: mocks.isPending,
      refetch: mocks.utxosRefetch,
    },
  }),
}))

vi.mock('@/hooks/useQueryDisplayWallet', () => ({
  useQueryDisplayWallet: () => ({
    walletInfo: mocks.walletInfo,
    queryResult: {
      data: { walletinfo: mocks.walletInfo },
      error: null,
      isFetching: false,
      isLoading: false,
      isPending: mocks.isPending,
      refetch: mocks.displayWalletRefetch,
    },
  }),
}))

const txid = (char: string) => char.repeat(64)
const address = 'bcrt1qrnz0thqslhxu86th069r9j6y7ldkgs2tzgf5wx'

const utxo = (overrides: Partial<Utxo>): Utxo => ({
  utxo: `${txid('a')}:0`,
  address,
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

const walletInfo = (status = 'new'): WalletInfoApiObject =>
  ({
    wallet_name: 'testing.jmdat',
    total_balance: '0',
    accounts: [
      {
        account: '0',
        branches: [
          {
            branch: "external addresses\tm/84'/1'/0'/0",
            entries: [
              {
                address,
                hd_path: "m/84'/1'/0'/0/0",
                status,
                label: '',
                balance: 0,
                used_count: 0,
              },
            ],
          },
        ],
      },
    ],
  }) as unknown as WalletInfoApiObject

const CaptureWalletInfo = ({
  onContext,
}: {
  onContext: (context: ReturnType<typeof useJamWalletInfoContext>) => void
}) => {
  const context = useJamWalletInfoContext()
  onContext(context)
  return <div>{context.walletName}</div>
}

describe('<JamWalletInfoContextProvider />', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.waitQueryError = null
    mocks.isPending = false
    mocks.utxos = [
      utxo({ utxo: `${txid('a')}:0`, value: 50_000, mixdepth: 0 }),
      utxo({ utxo: `${txid('b')}:1`, value: 75_000, mixdepth: 7, label: 'unknown jar' }),
      utxo({
        utxo: `${txid('c')}:2`,
        value: 150_000,
        mixdepth: 0,
        locktime: '2999-01-01 00:00:00',
        path: "m/84'/1'/0'/0/2:32503680000",
      }),
    ]
    mocks.walletInfo = walletInfo()
    mocks.utxosRefetch.mockResolvedValue({ data: { utxos: [utxo({ value: 25_000 })] } })
    mocks.displayWalletRefetch.mockResolvedValue({ data: { walletinfo: walletInfo() } })
  })

  it('is loading while the queries wait for the wallet session', () => {
    // a disabled query is pending, but not loading
    mocks.isPending = true
    const onContext = vi.fn<(context: ReturnType<typeof useJamWalletInfoContext>) => void>()
    const view = () => (
      <JamWalletInfoContextProvider walletFileName="testing.jmdat">
        <CaptureWalletInfo onContext={onContext} />
      </JamWalletInfoContextProvider>
    )
    const { rerender } = render(view())
    expect(onContext.mock.lastCall![0].isLoading).toBe(true)

    mocks.isPending = false
    rerender(view())
    expect(onContext.mock.lastCall![0].isLoading).toBe(false)
  })

  it('reuses unchanged summaries and refreshes changed wallet data', () => {
    let context: ReturnType<typeof useJamWalletInfoContext> | undefined
    const display = walletInfo()
    const branch = display.accounts![0].branches![0]
    branch.entries = Array.from({ length: 1000 }, () => ({ ...branch.entries![0] }))
    mocks.walletInfo = display
    const capture = (value: ReturnType<typeof useJamWalletInfoContext>) => {
      context = value
    }
    const view = (name: `${string}.jmdat` = 'testing.jmdat') => (
      <JamWalletInfoContextProvider walletFileName={name}>
        <CaptureWalletInfo onContext={capture} />
      </JamWalletInfoContextProvider>
    )
    const { rerender } = render(view())
    const accounts = context!.accountSummary
    const addresses = context!.addressSummary
    expect(getAddressInfo).toHaveBeenCalledTimes(1000)
    rerender(view())
    expect(getAddressInfo).toHaveBeenCalledTimes(1000)
    expect(context!.accountSummary).toBe(accounts)
    expect(context!.addressSummary).toBe(addresses)
    mocks.utxos = [...mocks.utxos]
    rerender(view())
    expect(getAddressInfo).toHaveBeenCalledTimes(1000)
    mocks.walletInfo = walletInfo('cj-out')
    rerender(view())
    expect(getAddressInfo).toHaveBeenCalledTimes(1001)
    expect(context!.addressSummary[address].status).toBe('cj-out')
    expect(context!.addressSummary).not.toBe(addresses)
    mocks.walletInfo = walletInfo('reserved')
    rerender(view('other.jmdat'))
    expect(getAddressInfo).toHaveBeenCalledTimes(1002)
    expect(context!.addressSummary[address].status).toBe('reserved')
    mocks.walletInfo = undefined
    rerender(view('other.jmdat'))
    expect(context!.accountSummary).toEqual({})
    expect(context!.addressSummary).toEqual({})
  })

  it('combines wallet display data with utxos into jar, address, and account summaries', () => {
    let context: ReturnType<typeof useJamWalletInfoContext> | undefined

    render(
      <JamWalletInfoContextProvider walletFileName="testing.jmdat">
        <CaptureWalletInfo onContext={(value) => (context = value)} />
      </JamWalletInfoContextProvider>,
    )

    expect(screen.getByText('testing')).toBeInTheDocument()
    expect(context?.walletName).toBe('testing')
    expect(context?.jars.map((jar) => jar.jarIndex)).toEqual([0, 1, 2, 3, 4, 7])
    expect(context?.jars.find((jar) => jar.jarIndex === 7)?.name).toBe('Jar #7')
    expect(context?.fidelityBondSummary.fbOutputs.map((entry) => entry.utxo)).toEqual([`${txid('c')}:2`])
    expect(context?.hasEligibleFidelityBondUtxo).toBe(false)
    expect(context?.accountSummary[0].branches[0]).toMatchObject({
      type: 'external addresses',
      derivation: "m/84'/1'/0'/0",
    })
    expect(context?.addressSummary[address]).toMatchObject({
      jarIndex: 0,
      used: false,
      status: 'new',
    })
    expect(context?.detectedNetwork).toBe(Network.regtest)
    expect(context?.isLoading).toBe(false)
    expect(context?.isFetching).toBe(false)
    expect(context?.error).toBeNull()
  })

  it('reports when an eligible fidelity-bond UTXO is available', () => {
    let context: ReturnType<typeof useJamWalletInfoContext> | undefined
    mocks.walletInfo = walletInfo('cj-out')

    render(
      <JamWalletInfoContextProvider walletFileName="testing.jmdat">
        <CaptureWalletInfo onContext={(value) => (context = value)} />
      </JamWalletInfoContextProvider>,
    )

    expect(context?.hasEligibleFidelityBondUtxo).toBe(true)
  })

  it('handles malformed accounts, missing branches, and entries without a status', () => {
    let context: ReturnType<typeof useJamWalletInfoContext> | undefined
    mocks.walletInfo = {
      accounts: [
        { account: undefined, branches: [] },
        { account: '0', branches: undefined },
        {
          account: '1',
          branches: [
            {
              branch: "external addresses\tm/84'/1'/1'/0",
              entries: [
                { address, hd_path: "m/84'/1'/1'/0/0", status: undefined, label: '', balance: 0, used_count: 0 },
                { address: '', hd_path: "m/84'/1'/1'/0/1", status: 'new', label: '', balance: 0, used_count: 0 },
              ],
            },
          ],
        },
      ],
    } as unknown as WalletInfoApiObject

    render(
      <JamWalletInfoContextProvider walletFileName="testing.jmdat">
        <CaptureWalletInfo onContext={(value) => (context = value)} />
      </JamWalletInfoContextProvider>,
    )

    // entry without a status and entry without an address are both skipped
    expect(context?.addressSummary[address]).toBeUndefined()
  })

  it('sorts multiple fidelity bonds by lock state and value', () => {
    let context: ReturnType<typeof useJamWalletInfoContext> | undefined
    mocks.utxos = [
      utxo({
        utxo: `${txid('d')}:0`,
        value: 100_000,
        locktime: '2999-01-01 00:00:00',
        path: "m/84'/1'/0'/0/0:32503680000",
      }),
      utxo({
        utxo: `${txid('e')}:1`,
        value: 300_000,
        locktime: '2999-01-01 00:00:00',
        path: "m/84'/1'/0'/0/1:32503680000",
      }),
      utxo({
        utxo: `${txid('f')}:2`,
        value: 200_000,
        locktime: '2000-01-01 00:00:00',
        path: "m/84'/1'/0'/0/2:946684800",
      }),
    ]

    render(
      <JamWalletInfoContextProvider walletFileName="testing.jmdat">
        <CaptureWalletInfo onContext={(value) => (context = value)} />
      </JamWalletInfoContextProvider>,
    )

    const fbUtxos = context?.fidelityBondSummary.fbOutputs.map((entry) => entry.utxo)
    // both locked bonds come before the expired one; higher value wins among locked
    expect(fbUtxos).toHaveLength(3)
    expect(fbUtxos?.slice(0, 2)).toEqual([`${txid('e')}:1`, `${txid('d')}:0`])
    expect(context?.fidelityBondSummary.numberOfUnfrozenFbOutputs).toBe(3)
  })

  it('calculates the number of unfrozen fidelity bond outputs', () => {
    let context: ReturnType<typeof useJamWalletInfoContext> | undefined
    mocks.utxos = [
      utxo({
        utxo: `${txid('a')}:0`,
        locktime: '2999-01-01 00:00:00',
        path: `m/84'/0'/0'/0/0:123`,
        frozen: false,
      }),
      utxo({
        utxo: `${txid('b')}:1`,
        locktime: '2999-01-01 00:00:00',
        path: `m/84'/0'/0'/0/1:123`,
        frozen: true,
      }),
      utxo({
        utxo: `${txid('c')}:2`,
        locktime: '2999-01-01 00:00:00',
        path: `m/84'/0'/0'/0/2:123`,
        frozen: false,
      }),
    ]

    render(
      <JamWalletInfoContextProvider walletFileName="testing.jmdat">
        <CaptureWalletInfo onContext={(value) => (context = value)} />
      </JamWalletInfoContextProvider>,
    )

    expect(context?.fidelityBondSummary.fbOutputs).toHaveLength(3)
    expect(context?.fidelityBondSummary.numberOfUnfrozenFbOutputs).toBe(2)
  })

  it('detects the network from a utxo sample when no address info is available', () => {
    let context: ReturnType<typeof useJamWalletInfoContext> | undefined
    mocks.walletInfo = undefined
    mocks.utxos = [utxo({ utxo: `${txid('a')}:0`, external: false })]

    render(
      <JamWalletInfoContextProvider walletFileName="testing.jmdat">
        <CaptureWalletInfo onContext={(value) => (context = value)} />
      </JamWalletInfoContextProvider>,
    )

    expect(context?.detectedNetwork).toBe(Network.regtest)
  })

  it('applies a delay before refetching when requested', async () => {
    let context: ReturnType<typeof useJamWalletInfoContext> | undefined

    render(
      <JamWalletInfoContextProvider walletFileName="testing.jmdat">
        <CaptureWalletInfo onContext={(value) => (context = value)} />
      </JamWalletInfoContextProvider>,
    )

    await context?.refetch({ delayBefore: 1 })
    expect(mocks.utxosRefetch).toHaveBeenCalledWith({ throwOnError: true })
  })

  it('refetches utxos before refreshing display wallet data', async () => {
    let context: ReturnType<typeof useJamWalletInfoContext> | undefined

    render(
      <JamWalletInfoContextProvider walletFileName="testing.jmdat">
        <CaptureWalletInfo onContext={(value) => (context = value)} />
      </JamWalletInfoContextProvider>,
    )

    const balanceSummary = await context?.refetch()

    await waitFor(() => expect(mocks.utxosRefetch).toHaveBeenCalledWith({ throwOnError: true }))
    expect(mocks.displayWalletRefetch).toHaveBeenCalledWith({ throwOnError: true })
    expect(balanceSummary?.calculatedTotalBalanceInSats).toBe(25_000)
  })

  it('removes spent utxos from waitForUtxosToBeSpent in an effect', () => {
    let context: ReturnType<typeof useJamWalletInfoContext> | undefined
    const targetUtxo = `${txid('a')}:0` as const
    mocks.utxos = [utxo({ utxo: targetUtxo })]

    const { rerender } = render(
      <JamWalletInfoContextProvider walletFileName="testing.jmdat">
        <CaptureWalletInfo onContext={(value) => (context = value)} />
      </JamWalletInfoContextProvider>,
    )

    act(() => {
      context?.setWaitForUtxosToBeSpent([targetUtxo])
    })
    expect(context?.waitForUtxosToBeSpent).toEqual([targetUtxo])

    mocks.utxos = []
    rerender(
      <JamWalletInfoContextProvider walletFileName="testing.jmdat">
        <CaptureWalletInfo onContext={(value) => (context = value)} />
      </JamWalletInfoContextProvider>,
    )

    expect(context?.waitForUtxosToBeSpent).toEqual([])
  })

  it('clears waitForUtxosToBeSpent on query error without triggering a render-phase state update', () => {
    let context: ReturnType<typeof useJamWalletInfoContext> | undefined
    const targetUtxo = `${txid('a')}:0` as const
    mocks.utxos = [utxo({ utxo: targetUtxo })]

    const { rerender } = render(
      <JamWalletInfoContextProvider walletFileName="testing.jmdat">
        <CaptureWalletInfo onContext={(value) => (context = value)} />
      </JamWalletInfoContextProvider>,
    )

    act(() => {
      context?.setWaitForUtxosToBeSpent([targetUtxo])
    })
    expect(context?.waitForUtxosToBeSpent).toEqual([targetUtxo])

    vi.mocked(useQuery).mockClear()
    mocks.waitQueryError = new Error('wait query failed')
    rerender(
      <JamWalletInfoContextProvider walletFileName="testing.jmdat">
        <CaptureWalletInfo onContext={(value) => (context = value)} />
      </JamWalletInfoContextProvider>,
    )

    // JamWalletInfoContextProvider calls useQuery once per render; a render-phase setState would double this to 2
    expect(vi.mocked(useQuery)).toHaveBeenCalledTimes(1)
    expect(context?.waitForUtxosToBeSpent).toEqual([])
  })
})

/**
 * Reference implementation of the old O(n²) combinedUtxosHash logic.
 * Used only in tests to verify the optimized implementation is a drop-in replacement.
 */
const combinedUtxosHashReference = (utxoList: Utxo[]): string => {
  const utxoIds = utxoList.map((it) => hexToBytes(it.utxo.split(':', 1)[0]))
  const combinedUtxoIds = new Uint8Array(utxoIds.reduce((acc, current) => [...acc, ...current], [] as number[]))
  return bytesToHex(sha256(combinedUtxoIds))
}

describe('combinedUtxosHash — optimized vs reference (regression)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.waitQueryError = null
    mocks.walletInfo = undefined
    mocks.utxosRefetch.mockResolvedValue({ data: { utxos: [] } })
    mocks.displayWalletRefetch.mockResolvedValue({ data: { walletinfo: undefined } })
  })

  /** Render the provider with the given UTXO list and capture the computed utxosHashHex. */
  // eslint-disable-next-line unicorn/consistent-function-scoping -- okay in tests
  const captureHash = (utxoList: Utxo[]): string => {
    mocks.utxos = utxoList
    let captured = ''
    render(
      <JamWalletInfoContextProvider walletFileName="testing.jmdat">
        <CaptureWalletInfo onContext={(context) => (captured = context.utxosHashHex)} />
      </JamWalletInfoContextProvider>,
    )
    return captured
  }

  it('produces the same hash for an empty UTXO list', () => {
    const utxoList: Utxo[] = []
    const actual = captureHash(utxoList)
    expect(actual).toBe(combinedUtxosHashReference(utxoList))
    expect(actual).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855')
  })

  it('produces the same hash for a single UTXO', () => {
    const utxoList = [utxo({ utxo: `${txid('a')}:0` })]
    const actual = captureHash(utxoList)
    expect(actual).toBe(combinedUtxosHashReference(utxoList))
    expect(actual).toBe('e0e77a507412b120f6ede61f62295b1a7b2ff19d3dcc8f7253e51663470c888e')
  })

  it('is okay for it to produce the same hash for different output in same txid', () => {
    const utxoList0 = [utxo({ utxo: `${txid('a')}:0` })]
    const actual0 = captureHash(utxoList0)
    expect(actual0).toBe(combinedUtxosHashReference(utxoList0))
    expect(actual0).toBe('e0e77a507412b120f6ede61f62295b1a7b2ff19d3dcc8f7253e51663470c888e')

    const utxoList1 = [utxo({ utxo: `${txid('a')}:1` })]
    const actual1 = captureHash(utxoList1)
    expect(actual1).toBe(combinedUtxosHashReference(utxoList1))
    expect(actual1).toBe('e0e77a507412b120f6ede61f62295b1a7b2ff19d3dcc8f7253e51663470c888e')
    expect(actual1).toBe(actual0)
  })

  it('produces the same hash for multiple UTXOs', () => {
    const utxoList = [
      utxo({ utxo: `${txid('a')}:0` }),
      utxo({ utxo: `${txid('b')}:1` }),
      utxo({ utxo: `${txid('c')}:2` }),
    ]

    const actual = captureHash(utxoList)
    expect(actual).toBe(combinedUtxosHashReference(utxoList))
    expect(actual).toBe('6bdaf8651d78f983ab7ce864414ace095b2942cbe5ff43deade48d51aa34b2cd')
  })

  it('produces the same hash for UTXOs whose txid bytes vary across the full byte range', () => {
    const utxoList = [
      utxo({ utxo: `${txid('1')}:0` }),
      utxo({ utxo: `${'ab'.repeat(32)}:3` }),
      utxo({ utxo: `${'ff'.repeat(32)}:7` }),
    ]
    expect(captureHash(utxoList)).toBe(combinedUtxosHashReference(utxoList))
  })

  it('produces the same hash for a large UTXO set (50 entries)', () => {
    const chars = '0123456789abcdef'
    const utxoList = Array.from({ length: 50 }, (_, i) => {
      const ch = chars[i % chars.length]
      return utxo({ utxo: `${ch.repeat(64)}:${i}`, mixdepth: i % 5 })
    })
    expect(captureHash(utxoList)).toBe(combinedUtxosHashReference(utxoList))
  })
})
