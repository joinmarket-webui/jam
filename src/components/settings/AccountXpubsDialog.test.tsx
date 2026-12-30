import type { ReactNode } from 'react'
import type { UseQueryResult } from '@tanstack/react-query'
import { act, render, screen, fireEvent } from '@testing-library/react'
import { Network } from 'bitcoin-address-validation'
import { afterEach, describe, expect, it, vi, beforeEach } from 'vitest'
import { DUMMY_SEED_PHRASE } from '@/lib/utils'
import { AccountXpubsAccordion, AccountXpubsDialog } from './AccountXpubsDialog'

type ChildrenProps = { children: ReactNode }
type DialogProps = ChildrenProps & { open?: boolean; onOpenChange?: (open: boolean) => void }

type SeedQueryState = {
  data: string[] | undefined
  error: { message: string } | null
  isFetching: boolean
  dataUpdatedAt: number
}

type XpubsQueryState = {
  data: unknown[] | undefined
  error: { message: string } | null
  isFetching: boolean
  dataUpdatedAt: number
}

// Mutable holder for mock return values, reset in beforeEach.
const h = vi.hoisted(() => ({
  network: 'mainnet',
  jars: [] as unknown[],
  seed: {
    data: undefined as string[] | undefined,
    error: null as { message: string } | null,
    isFetching: false,
    dataUpdatedAt: 0,
  },
  xpubs: {
    data: [] as unknown[] | undefined,
    error: null as { message: string } | null,
    isFetching: false,
    dataUpdatedAt: 0,
  },
  seedRefetch: vi.fn(() => Promise.resolve()),
  seedSelect: undefined as ((data: { seedphrase: string }) => string[]) | undefined,
  xpubsQueryFn: undefined as (() => Promise<unknown>) | undefined,
  removeQueries: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
}))

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}))

vi.mock('@joinmarket-webui/joinmarket-api-ts/@tanstack/react-query', () => ({
  getseedOptions: vi.fn(() => ({ queryKey: ['mock'], queryFn: vi.fn() })),
}))

vi.mock('sonner', () => ({
  toast: {
    success: (message: string) => {
      h.toastSuccess(message)
    },
    error: (message: string) => {
      h.toastError(message)
    },
  },
}))

vi.mock('@tanstack/react-query', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@tanstack/react-query')>()
  return {
    ...actual,
    // The component calls useQuery twice: the seed query (has `select`) and the
    // accountXpubs query (has `queryFn` but no `select`). Distinguish by `select`.
    useQuery: (options: {
      select?: (data: { seedphrase: string }) => string[]
      queryKey?: unknown
      queryFn?: () => Promise<unknown>
    }) => {
      if (options.select !== undefined) {
        h.seedSelect = options.select
        return {
          data: h.seed.data,
          error: h.seed.error,
          isFetching: h.seed.isFetching,
          dataUpdatedAt: h.seed.dataUpdatedAt,
          refetch: h.seedRefetch,
        } as unknown as UseQueryResult
      }
      h.xpubsQueryFn = options.queryFn
      return {
        data: h.xpubs.data,
        error: h.xpubs.error,
        isFetching: h.xpubs.isFetching,
        dataUpdatedAt: h.xpubs.dataUpdatedAt,
      } as unknown as UseQueryResult
    },
    useQueryClient: () => ({ removeQueries: h.removeQueries }),
  }
})

vi.mock('@/context/JamWalletInfoContext', () => ({
  useJars: () => ({ jars: h.jars }),
  useDetectNetwork: () => ({ network: h.network }),
}))

vi.mock('@/hooks/useApiClient', () => ({
  useApiClient: () => ({}),
}))

vi.mock('../utils/PasswordVerificationForm', () => ({
  PasswordVerificationForm: ({ onSubmit, onCancel }: { onSubmit: () => void; onCancel: () => void }) => (
    <>
      <button onClick={onSubmit}>Verify Password</button>
      <button onClick={onCancel}>Cancel Verification</button>
    </>
  ),
}))

vi.mock('../ui/jam/BitcoinQrCode', () => ({
  BitcoinXpubQrCode: ({ xpub }: { xpub: string }) => <div data-testid="qr-code">{xpub}</div>,
}))

vi.mock('@/components/ui/dialog', () => ({
  Dialog: ({ children, open, onOpenChange }: DialogProps) =>
    open ? (
      <div data-testid="dialog">
        <button onClick={() => onOpenChange?.(false)}>Close</button>
        {children}
      </div>
    ) : null,
  DialogContent: ({ children }: ChildrenProps) => <div>{children}</div>,
  DialogHeader: ({ children }: ChildrenProps) => <div>{children}</div>,
  DialogTitle: ({ children }: ChildrenProps) => <div>{children}</div>,
  DialogDescription: ({ children }: ChildrenProps) => <div>{children}</div>,
  DialogFooter: ({ children }: ChildrenProps) => <div>{children}</div>,
}))

const setSeed = (state: Partial<SeedQueryState>) => {
  Object.assign(h.seed, state)
}
const setXpubs = (state: Partial<XpubsQueryState>) => {
  Object.assign(h.xpubs, state)
}

const AUTO_CLOSE_TIMEOUT = 5_000

const verify = () => {
  fireEvent.click(screen.getByText('Verify Password'))
}

const advance = (ms: number) => {
  act(() => {
    vi.advanceTimersByTime(ms)
  })
}

beforeEach(() => {
  h.network = 'mainnet'
  h.jars = []
  h.seed = { data: undefined, error: null, isFetching: false, dataUpdatedAt: 0 }
  h.xpubs = { data: [], error: null, isFetching: false, dataUpdatedAt: 0 }
  h.seedRefetch.mockClear()
  h.seedSelect = undefined
  h.xpubsQueryFn = undefined
  h.removeQueries.mockClear()
  h.toastSuccess.mockClear()
  h.toastError.mockClear()
})

describe('AccountXpubsAccordion', () => {
  it('renders multiple accounts and their xpubs', () => {
    const mockValues = [
      {
        accountIndex: 0,
        accountName: 'Default',
        path: "m/84'/0'/0'",
        xpubs: [
          {
            name: 'zpub',
            network: Network.mainnet,
            path: "m/84'/0'/0'",
            xpub: 'zpub123',
          },
        ],
      },
    ]

    render(<AccountXpubsAccordion values={mockValues} />)

    expect(screen.getByText('Default')).toBeInTheDocument()
    fireEvent.click(screen.getByText('Default'))
    expect(screen.getByText('zpub123')).toBeInTheDocument()
  })
})

describe('AccountXpubsDialog', () => {
  it('renders password verification form initially', () => {
    render(
      <AccountXpubsDialog
        open={true}
        onOpenChange={vi.fn()}
        walletFileName="test.jmdat"
        hashedPassword="hash"
        autoCloseTimeout={AUTO_CLOSE_TIMEOUT}
      />,
    )

    expect(screen.getByText('settings.xpubs_modal.verification.title')).toBeInTheDocument()
    expect(screen.getByText('Verify Password')).toBeInTheDocument()
  })

  it('renders xpubs after password is verified', () => {
    render(
      <AccountXpubsDialog
        open={true}
        onOpenChange={vi.fn()}
        walletFileName="test.jmdat"
        hashedPassword="hash"
        autoCloseTimeout={AUTO_CLOSE_TIMEOUT}
      />,
    )

    fireEvent.click(screen.getByText('Verify Password'))

    expect(screen.getByText('settings.xpubs_modal.title')).toBeInTheDocument()
  })

  // eslint-disable-next-line unicorn/consistent-function-scoping -- okay in tests
  const renderDialog = (onOpenChange = vi.fn()) =>
    render(
      <AccountXpubsDialog
        open={true}
        onOpenChange={onOpenChange}
        walletFileName="test.jmdat"
        hashedPassword="hash"
        autoCloseTimeout={AUTO_CLOSE_TIMEOUT}
      />,
    )

  it('trims leading and trailing whitespace when selecting seedphrase words', () => {
    renderDialog()
    expect(h.seedSelect?.({ seedphrase: '  word1 word2  ' })).toEqual(['word1', 'word2'])
  })

  it('shows a loading spinner while the xpubs are being derived', () => {
    setSeed({ data: ['word'] })
    setXpubs({ data: undefined, isFetching: true })
    renderDialog()
    verify()
    expect(screen.getByText('global.loading')).toBeInTheDocument()
  })

  it('renders the derived account xpubs once loaded', () => {
    setSeed({ data: ['word'] })
    setXpubs({
      data: [
        {
          accountIndex: 0,
          accountName: 'Default',
          path: "m/84'/0'/0'",
          xpubs: [{ name: 'zpub', network: Network.mainnet, path: "m/84'/0'/0'", xpub: 'zpub-loaded' }],
        },
      ],
    })
    renderDialog()
    verify()
    expect(screen.getByText('settings.xpubs_modal.text_info_title')).toBeInTheDocument()
    expect(screen.getByText('Default')).toBeInTheDocument()
  })

  // Expected values are BIP84 account xpubs of DUMMY_SEED_PHRASE; m/84'/0'/0' is the BIP84 test vector.
  it.each([
    {
      network: Network.mainnet,
      expected: [
        "m/84'/0'/0'",
        'zpub6rFR7y4Q2AijBEqTUquhVz398htDFrtymD9xYYfG1m4wAcvPhXNfE3EfH1r1ADqtfSdVCToUG868RvUUkgDKf31mGDtKsAYz2oz2AGutZYs',
        "m/84'/0'/4'",
        'zpub6rFR7y4Q2AijM8GBWicX3FmPEK8juiGC1TueN7qQzGFLTKQbFrQsgBwrco3DgKidS4DwYUC12UULUux5XvPtgzmy1HoDpDhGABnnEyBQzsL',
      ],
    },
    {
      network: Network.regtest,
      expected: [
        "m/84'/1'/0'",
        'vpub5Y6cjg78GGuNLsaPhmYsiw4gYX3HoQiRBiSwDaBXKUafCt9bNwWQiitDk5VZ5BVxYnQdwoTyXSs2JHRPAgjAvtbBrf8ZhDYe2jWAqvZVnsc',
        "m/84'/1'/4'",
        'vpub5Y6cjg78GGuNXTZwgaTndzbFsD1BnNbsUNzrCiYzXintG1DHpvA9GjHGWkGCcrjui8XWYqGTJNJcvHyvYWCdRtvFuAmujMFUpAEby54Srm3',
      ],
    },
  ])('derives the account xpubs from the seed phrase ($network)', async ({ network, expected }) => {
    h.network = network
    h.jars = [
      { jarIndex: 0, name: 'Apricot' },
      { jarIndex: 4, name: 'Elderberry' },
    ]
    setSeed({ data: DUMMY_SEED_PHRASE })
    renderDialog()

    const [path0, xpub0, path4, xpub4] = expected
    await expect(h.xpubsQueryFn?.()).resolves.toEqual([
      {
        accountIndex: 0,
        accountName: 'Apricot',
        path: path0,
        xpubs: [{ name: xpub0.slice(0, 4), network, path: path0, xpub: xpub0 }],
      },
      {
        accountIndex: 4,
        accountName: 'Elderberry',
        path: path4,
        xpubs: [{ name: xpub4.slice(0, 4), network, path: path4, xpub: xpub4 }],
      },
    ])
  })

  it('shows the no-data message when there are no xpubs', () => {
    setSeed({ data: ['word'] })
    setXpubs({ data: [] })
    renderDialog()
    verify()
    expect(screen.getByText('settings.xpubs_modal.text_error_no_data')).toBeInTheDocument()
  })

  it('shows an error alert when the seed query fails', () => {
    setSeed({ data: undefined, error: { message: 'seed boom' } })
    setXpubs({ data: undefined })
    renderDialog()
    verify()
    expect(screen.getByText('seed boom')).toBeInTheDocument()
  })

  it('shows an error alert when the xpubs query fails', () => {
    setSeed({ data: ['word'] })
    setXpubs({ data: undefined, error: { message: 'xpub boom' } })
    renderDialog()
    verify()
    expect(screen.getByText('xpub boom')).toBeInTheDocument()
  })

  it('closes and clears cached queries via the close button', () => {
    setSeed({ data: ['word'] })
    setXpubs({ data: [] })
    const onOpenChange = vi.fn()
    renderDialog(onOpenChange)
    verify()
    fireEvent.click(screen.getByText('global.close'))
    expect(onOpenChange).toHaveBeenCalledWith(false)
    expect(h.removeQueries).toHaveBeenCalled()
  })

  describe('auto-close timeout', () => {
    const NOW = 1_700_000_000_000
    const SEED_QUERY_KEY = { queryKey: ['mock'] }
    const XPUBS_QUERY_KEY = { queryKey: ['test.jmdat', 'xpubs'] }

    beforeEach(() => {
      vi.useFakeTimers({ now: NOW })
      setSeed({ data: ['word'] })
      setXpubs({ data: [], dataUpdatedAt: NOW })
    })

    afterEach(() => {
      vi.useRealTimers()
    })

    it('keeps the xpubs and the cached seed until the timeout expires', () => {
      renderDialog()
      verify()
      h.removeQueries.mockClear()

      advance(AUTO_CLOSE_TIMEOUT - 1_000)

      expect(screen.getByText('settings.xpubs_modal.title')).toBeInTheDocument()
      expect(screen.getByText('1s')).toBeInTheDocument()
      expect(h.removeQueries).not.toHaveBeenCalled()
    })

    it('hides the xpubs and removes the seed and xpubs from the cache once the timeout expires', () => {
      const onOpenChange = vi.fn()
      renderDialog(onOpenChange)
      verify()
      h.removeQueries.mockClear()

      advance(AUTO_CLOSE_TIMEOUT + 500)

      expect(screen.queryByText('settings.xpubs_modal.title')).not.toBeInTheDocument()
      expect(screen.getByText('settings.xpubs_modal.verification.title')).toBeInTheDocument()
      expect(h.removeQueries).toHaveBeenCalledWith(SEED_QUERY_KEY)
      expect(h.removeQueries).toHaveBeenCalledWith(XPUBS_QUERY_KEY)
      // the dialog falls back to the password step instead of closing
      expect(onOpenChange).not.toHaveBeenCalled()
    })

    it('counts the timeout from when the xpubs were derived if that was after the password verification', () => {
      // the xpubs finished deriving 3 seconds after the password was verified
      setXpubs({ data: [], dataUpdatedAt: NOW + 3_000 })
      renderDialog()
      verify()

      advance(AUTO_CLOSE_TIMEOUT + 500)
      expect(screen.getByText('settings.xpubs_modal.title')).toBeInTheDocument()

      advance(3_000)
      expect(screen.getByText('settings.xpubs_modal.verification.title')).toBeInTheDocument()
    })

    it('counts the timeout from the password verification if the xpubs were derived before', () => {
      // e.g. xpubs still cached from an earlier verification
      setXpubs({ data: [], dataUpdatedAt: NOW - 3_000 })
      renderDialog()
      verify()

      advance(AUTO_CLOSE_TIMEOUT - 500)
      expect(screen.getByText('settings.xpubs_modal.title')).toBeInTheDocument()

      advance(1_000)
      expect(screen.getByText('settings.xpubs_modal.verification.title')).toBeInTheDocument()
    })
  })

  it('clears cached queries when verification is cancelled', () => {
    const onOpenChange = vi.fn()
    renderDialog(onOpenChange)
    fireEvent.click(screen.getByText('Cancel Verification'))
    expect(onOpenChange).toHaveBeenCalledWith(false)
    expect(h.removeQueries).toHaveBeenCalled()
  })
})
