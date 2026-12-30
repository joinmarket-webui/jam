import { useState, type PropsWithChildren } from 'react'
import { createClient } from '@joinmarket-webui/joinmarket-api-ts'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { Network } from 'bitcoin-address-validation'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DUMMY_SEED_PHRASE } from '@/lib/utils'
import { AccountXpubsDialog } from './AccountXpubsDialog'
import { SeedPhraseDialog } from './SeedPhraseDialog'

const client = createClient({ baseUrl: 'http://localhost/api/v1' })

type DeferredHash = {
  password: string
  salt: string
  promise: Promise<string>
  resolve: (value: string) => void
  reject: (reason?: unknown) => void
}

const h = vi.hoisted(() => ({
  deferredHashes: [] as DeferredHash[],
  retainDialogChildren: false,
}))

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, options?: Record<string, unknown>) => key + (options ? ` ${JSON.stringify(options)}` : ''),
  }),
}))

vi.mock('@/hooks/useApiClient', () => ({
  useApiClient: () => client,
}))

vi.mock('@/context/JamWalletInfoContext', () => ({
  useJars: () => ({ jars: [{ jarIndex: 0, name: 'Apricot' }] }),
  useDetectNetwork: () => ({ network: Network.regtest }),
}))

vi.mock('@/lib/hash', () => ({
  hashPassword: (password: string, salt: string) => {
    let resolve!: (value: string) => void
    let reject!: (reason?: unknown) => void
    const promise = new Promise<string>((resolvePromise, rejectPromise) => {
      resolve = resolvePromise
      reject = rejectPromise
    })
    h.deferredHashes.push({ password, salt, promise, resolve, reject })
    return promise
  },
}))

vi.mock('@/components/ui/dialog', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/components/ui/dialog')>()
  return {
    ...actual,
    Dialog: ({
      open,
      onOpenChange,
      children,
    }: PropsWithChildren<{ open?: boolean; onOpenChange?: (open: boolean) => void }>) => {
      if (h.retainDialogChildren) {
        return (
          <div data-testid="retained-dialog" data-open={String(Boolean(open))}>
            <button data-testid="retained-close-btn" type="button" onClick={() => onOpenChange?.(false)}>
              close
            </button>
            {children}
          </div>
        )
      }
      return (
        <actual.Dialog open={open} onOpenChange={onOpenChange}>
          {children}
        </actual.Dialog>
      )
    },
    DialogContent: ({ children, className }: PropsWithChildren<{ className?: string }>) => {
      if (h.retainDialogChildren) {
        return <div className={className}>{children}</div>
      }
      return <actual.DialogContent className={className}>{children}</actual.DialogContent>
    },
    DialogHeader: ({ children }: PropsWithChildren) =>
      h.retainDialogChildren ? <div>{children}</div> : <actual.DialogHeader>{children}</actual.DialogHeader>,
    DialogTitle: ({ children, className }: PropsWithChildren<{ className?: string }>) =>
      h.retainDialogChildren ? (
        <h2 className={className}>{children}</h2>
      ) : (
        <actual.DialogTitle className={className}>{children}</actual.DialogTitle>
      ),
    DialogDescription: ({ children }: PropsWithChildren) =>
      h.retainDialogChildren ? <p>{children}</p> : <actual.DialogDescription>{children}</actual.DialogDescription>,
    DialogFooter: ({ children }: PropsWithChildren) =>
      h.retainDialogChildren ? <div>{children}</div> : <actual.DialogFooter>{children}</actual.DialogFooter>,
  }
})

type DialogKind = 'seed' | 'xpubs'

const DIALOG_META: Record<
  DialogKind,
  {
    verificationTitle: string
    verifiedTitle: string
    placeholder: string
    submitButton: string
  }
> = {
  seed: {
    verificationTitle: 'settings.seed_modal.verification.title',
    verifiedTitle: 'settings.seed_modal.title',
    placeholder: 'settings.seed_modal.verification.placeholder_password',
    submitButton: 'settings.seed_modal.verification.text_button_submit',
  },
  xpubs: {
    verificationTitle: 'settings.xpubs_modal.verification.title',
    verifiedTitle: 'settings.xpubs_modal.title',
    placeholder: 'settings.xpubs_modal.verification.placeholder_password',
    submitButton: 'settings.xpubs_modal.verification.text_button_submit',
  },
}

const EXPECTED_HASH = 'expected-test-hash'
const WRONG_HASH = 'wrong-test-hash'

function DialogHarness({ kind, initialOpen = true }: { kind: DialogKind; initialOpen?: boolean }) {
  const [open, setOpen] = useState(initialOpen)
  const [walletFileName, setWalletFileName] = useState<'wallet_a.jmdat' | 'wallet_b.jmdat'>('wallet_a.jmdat')
  const [hashedPassword, setHashedPassword] = useState(EXPECTED_HASH)

  const commonProps = {
    open,
    onOpenChange: setOpen,
    walletFileName,
    hashedPassword,
    autoCloseTimeout: 60_000,
  }

  return (
    <div>
      <button type="button" data-testid="parent-open" onClick={() => setOpen(true)}>
        open
      </button>
      <button type="button" data-testid="parent-close" onClick={() => setOpen(false)}>
        parent-close
      </button>
      <button
        type="button"
        data-testid="parent-switch-wallet"
        onClick={() => {
          setWalletFileName('wallet_b.jmdat')
          setHashedPassword('other-wallet-hash')
        }}
      >
        switch-wallet
      </button>
      {kind === 'seed' ? <SeedPhraseDialog {...commonProps} /> : <AccountXpubsDialog {...commonProps} />}
    </div>
  )
}

const flushAsync = async () => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0)
  })
}

const advanceDebounce = async () => {
  await act(async () => {
    vi.advanceTimersByTime(250)
    await Promise.resolve()
  })
}

const submitPassword = async (password: string, kind: DialogKind) => {
  const meta = DIALOG_META[kind]
  const input = screen.getByPlaceholderText(meta.placeholder)
  fireEvent.change(input, { target: { value: password } })
  fireEvent.click(screen.getByRole('button', { name: meta.submitButton }))
  await advanceDebounce()
}

describe('Password verification lifetime across SeedPhraseDialog and AccountXpubsDialog', () => {
  let queryClient: QueryClient
  let fetchMock: ReturnType<typeof vi.fn>

  beforeEach(() => {
    vi.useFakeTimers()
    h.deferredHashes = []
    h.retainDialogChildren = false
    fetchMock = vi.fn(() =>
      Promise.resolve(
        Response.json({
          seedphrase: DUMMY_SEED_PHRASE.join(' '),
        }),
      ),
    )
    vi.stubGlobal('fetch', fetchMock)
    queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  })

  afterEach(() => {
    for (const item of h.deferredHashes) {
      item.resolve(WRONG_HASH)
    }
    vi.clearAllTimers()
    vi.useRealTimers()
    vi.unstubAllGlobals()
    queryClient.clear()
  })

  const renderHarness = (kind: DialogKind, initialOpen = true) =>
    render(
      <QueryClientProvider client={queryClient}>
        <DialogHarness kind={kind} initialOpen={initialOpen} />
      </QueryClientProvider>,
    )

  describe.each<DialogKind>(['seed', 'xpubs'])('%s dialog', (kind) => {
    const meta = DIALOG_META[kind]

    it('rejects pending verification from an earlier opening after cancel and reopen', async () => {
      renderHarness(kind)

      await submitPassword('synthetic-correct-pw', kind)
      expect(h.deferredHashes).toHaveLength(1)

      fireEvent.click(screen.getByRole('button', { name: 'global.cancel' }))
      fireEvent.click(screen.getByTestId('parent-open'))

      expect(screen.getByText(meta.verificationTitle)).toBeInTheDocument()

      h.deferredHashes[0].resolve(EXPECTED_HASH)
      await flushAsync()

      expect(screen.getByText(meta.verificationTitle)).toBeInTheDocument()
      expect(screen.queryByText(meta.verifiedTitle)).not.toBeInTheDocument()
      expect(fetchMock).not.toHaveBeenCalled()
    })

    it('rejects pending verification after Escape dismissal and reopen', async () => {
      renderHarness(kind)

      await submitPassword('synthetic-correct-pw', kind)
      expect(h.deferredHashes).toHaveLength(1)

      fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
      fireEvent.click(screen.getByTestId('parent-open'))

      expect(screen.getByText(meta.verificationTitle)).toBeInTheDocument()

      h.deferredHashes[0].resolve(EXPECTED_HASH)
      await flushAsync()

      expect(screen.getByText(meta.verificationTitle)).toBeInTheDocument()
      expect(screen.queryByText(meta.verifiedTitle)).not.toBeInTheDocument()
      expect(fetchMock).not.toHaveBeenCalled()
    })

    it('rejects pending verification after parent-controlled open=false and reopen', async () => {
      renderHarness(kind)

      await submitPassword('synthetic-correct-pw', kind)
      expect(h.deferredHashes).toHaveLength(1)

      fireEvent.click(screen.getByTestId('parent-close'))
      fireEvent.click(screen.getByTestId('parent-open'))

      expect(screen.getByText(meta.verificationTitle)).toBeInTheDocument()

      h.deferredHashes[0].resolve(EXPECTED_HASH)
      await flushAsync()

      expect(screen.getByText(meta.verificationTitle)).toBeInTheDocument()
      expect(screen.queryByText(meta.verifiedTitle)).not.toBeInTheDocument()
      expect(fetchMock).not.toHaveBeenCalled()
    })

    it('does not approve or fetch seed when resolving while dialog remains closed', async () => {
      renderHarness(kind)

      await submitPassword('synthetic-correct-pw', kind)
      expect(h.deferredHashes).toHaveLength(1)

      fireEvent.click(screen.getByTestId('parent-close'))
      h.deferredHashes[0].resolve(EXPECTED_HASH)
      await flushAsync()

      expect(fetchMock).not.toHaveBeenCalled()

      fireEvent.click(screen.getByTestId('parent-open'))
      expect(screen.getByText(meta.verificationTitle)).toBeInTheDocument()
      expect(screen.queryByText(meta.verifiedTitle)).not.toBeInTheDocument()
    })

    it('invalidates pending verification when walletFileName or hashedPassword changes', async () => {
      renderHarness(kind)

      await submitPassword('synthetic-correct-pw', kind)
      expect(h.deferredHashes).toHaveLength(1)

      fireEvent.click(screen.getByTestId('parent-switch-wallet'))
      h.deferredHashes[0].resolve(EXPECTED_HASH)
      await flushAsync()

      expect(screen.getByText(meta.verificationTitle)).toBeInTheDocument()
      expect(screen.queryByText(meta.verifiedTitle)).not.toBeInTheDocument()
      expect(fetchMock).not.toHaveBeenCalled()
    })

    it('handles quick close/reopen while DialogContent remains mounted and allows fresh verification', async () => {
      h.retainDialogChildren = true
      renderHarness(kind)

      await submitPassword('synthetic-correct-pw', kind)
      expect(h.deferredHashes).toHaveLength(1)

      fireEvent.click(screen.getByTestId('retained-close-btn'))
      fireEvent.click(screen.getByTestId('parent-open'))

      h.deferredHashes[0].resolve(EXPECTED_HASH)
      await flushAsync()

      expect(screen.getByText(meta.verificationTitle)).toBeInTheDocument()
      expect(screen.queryByText(meta.verifiedTitle)).not.toBeInTheDocument()
      expect(fetchMock).not.toHaveBeenCalled()

      await submitPassword('synthetic-correct-pw', kind)
      expect(h.deferredHashes).toHaveLength(2)
      h.deferredHashes[1].resolve(EXPECTED_HASH)
      await flushAsync()

      expect(screen.getByText(meta.verifiedTitle)).toBeInTheDocument()
      expect(fetchMock).toHaveBeenCalledTimes(1)
    })

    it('ignores late rejected hash from earlier opening without surfacing stale error', async () => {
      renderHarness(kind)

      await submitPassword('synthetic-correct-pw', kind)
      expect(h.deferredHashes).toHaveLength(1)

      fireEvent.click(screen.getByRole('button', { name: 'global.cancel' }))
      fireEvent.click(screen.getByTestId('parent-open'))

      h.deferredHashes[0].reject(new Error('stale failure'))
      await flushAsync()

      expect(screen.getByText(meta.verificationTitle)).toBeInTheDocument()
      expect(screen.queryByText(/stale failure/)).not.toBeInTheDocument()
      expect(fetchMock).not.toHaveBeenCalled()
    })

    it('shows validation feedback on incorrect password and settles fresh submission after pre-debounce cancel', async () => {
      renderHarness(kind)

      // Submit and cancel BEFORE the 210ms debounce fires
      const input = screen.getByPlaceholderText(meta.placeholder)
      fireEvent.change(input, { target: { value: 'synthetic-correct-pw' } })
      fireEvent.click(screen.getByRole('button', { name: meta.submitButton }))
      fireEvent.click(screen.getByRole('button', { name: 'global.cancel' }))
      fireEvent.click(screen.getByTestId('parent-open'))

      // Wrong password in reopened dialog shows feedback and does not fetch
      await submitPassword('wrong-pw', kind)
      expect(h.deferredHashes).toHaveLength(1)
      h.deferredHashes[0].resolve(WRONG_HASH)
      await flushAsync()

      expect(screen.getByText(/text_error_password_incorrect/)).toBeInTheDocument()
      expect(fetchMock).not.toHaveBeenCalled()

      // Correct password succeeds
      await submitPassword('synthetic-correct-pw', kind)
      expect(h.deferredHashes).toHaveLength(2)
      h.deferredHashes[1].resolve(EXPECTED_HASH)
      await flushAsync()

      expect(screen.getByText(meta.verifiedTitle)).toBeInTheDocument()
      expect(fetchMock).toHaveBeenCalledTimes(1)
    })
  })

  it('prevents an old completion from restarting timeout or altering reveal state in SeedPhraseDialog', async () => {
    renderHarness('seed')

    await submitPassword('synthetic-correct-pw', 'seed')
    expect(h.deferredHashes).toHaveLength(1)

    fireEvent.click(screen.getByRole('button', { name: 'global.cancel' }))
    fireEvent.click(screen.getByTestId('parent-open'))

    await submitPassword('synthetic-correct-pw', 'seed')
    expect(h.deferredHashes).toHaveLength(2)
    h.deferredHashes[1].resolve(EXPECTED_HASH)
    await flushAsync()
    await flushAsync()

    expect(screen.getByText('settings.seed_modal.title')).toBeInTheDocument()
    const revealSwitch = screen.getByRole('switch')
    expect(revealSwitch).toBeEnabled()
    fireEvent.click(revealSwitch)
    expect(revealSwitch).toHaveAttribute('aria-checked', 'true')

    // Advance 30s into the 60s timeout
    act(() => {
      vi.advanceTimersByTime(30_000)
    })
    expect(screen.getByText('30s')).toBeInTheDocument()

    // Old verification resolves late — must NOT reset timer to 60s or reset reveal state
    h.deferredHashes[0].resolve(EXPECTED_HASH)
    await flushAsync()

    expect(screen.getByText('30s')).toBeInTheDocument()
    expect(screen.getByRole('switch')).toHaveAttribute('aria-checked', 'true')
  })
})
