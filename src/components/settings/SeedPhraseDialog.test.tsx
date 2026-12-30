import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { WalletFileName } from '@/lib/utils'
import { SeedPhraseDialog } from './SeedPhraseDialog'

type SeedQuery = {
  data?: string[]
  error?: { message: string }
  isFetching: boolean
  refetch: () => Promise<unknown>
  dataUpdatedAt: number
}

const refetch = vi.fn<() => Promise<unknown>>().mockResolvedValue(undefined)
const removeQueries = vi.fn()
let seedQuery: SeedQuery
let seedSelect: ((data: { seedphrase: string }) => string[]) | undefined

vi.mock('@joinmarket-webui/joinmarket-api-ts/@tanstack/react-query', () => ({
  getseedOptions: () => ({ queryKey: ['seed'] }),
}))

vi.mock('@tanstack/react-query', () => ({
  useQuery: (options: { select?: (data: { seedphrase: string }) => string[] }) => {
    seedSelect = options.select
    return seedQuery
  },
  useQueryClient: () => ({ removeQueries }),
}))

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))

vi.mock('@/hooks/useApiClient', () => ({
  useApiClient: () => ({}),
}))

vi.mock('../ui/jam/SeedPhraseGrid', () => ({
  SeedPhraseGrid: ({ value, masked }: { value: string[]; masked?: boolean }) => (
    <div data-testid="seed-grid" data-masked={String(Boolean(masked))}>
      {value.join(' ')}
    </div>
  ),
}))

vi.mock('../ui/spinner', () => ({
  Spinner: () => <div data-testid="spinner" />,
}))

vi.mock('../ui/switch', () => ({
  Switch: ({ checked, onCheckedChange }: { checked?: boolean; onCheckedChange?: (checked: boolean) => void }) => (
    <button data-testid="reveal-switch" aria-checked={checked} onClick={() => onCheckedChange?.(!checked)} />
  ),
}))

vi.mock('../utils/PasswordVerificationForm', () => ({
  PasswordVerificationForm: ({ onSubmit, onCancel }: { onSubmit: () => void; onCancel: () => void }) => (
    <div>
      <button data-testid="verify" onClick={onSubmit} />
      <button data-testid="cancel" onClick={onCancel} />
    </div>
  ),
}))

const baseProps = {
  open: true,
  walletFileName: 'wallet.jmdat' as WalletFileName,
  hashedPassword: 'hash',
  autoCloseTimeout: 60_000,
}

const verify = () => fireEvent.click(screen.getByTestId('verify'))
const advance = (ms: number) =>
  act(() => {
    vi.advanceTimersByTime(ms)
  })

describe('SeedPhraseDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    seedQuery = { data: undefined, error: undefined, isFetching: false, refetch, dataUpdatedAt: 0 }
    seedSelect = undefined
  })

  it('trims leading and trailing whitespace when selecting seedphrase words', () => {
    render(<SeedPhraseDialog {...baseProps} onOpenChange={vi.fn()} />)
    expect(seedSelect?.({ seedphrase: '  word1 word2  ' })).toEqual(['word1', 'word2'])
  })

  it('shows the password verification form before verification', () => {
    render(<SeedPhraseDialog {...baseProps} onOpenChange={vi.fn()} />)
    expect(screen.getByText('settings.seed_modal.verification.title')).toBeInTheDocument()
  })

  it('shows a spinner while fetching after verification', () => {
    seedQuery = { ...seedQuery, isFetching: true }
    render(<SeedPhraseDialog {...baseProps} onOpenChange={vi.fn()} />)
    verify()
    expect(screen.getByTestId('spinner')).toBeInTheDocument()
  })

  it('renders the seed grid and toggles reveal after verification', () => {
    seedQuery = { ...seedQuery, data: ['word1', 'word2'] }
    render(<SeedPhraseDialog {...baseProps} onOpenChange={vi.fn()} />)
    verify()
    expect(screen.getByTestId('seed-grid')).toHaveTextContent('word1 word2')
    fireEvent.click(screen.getByTestId('reveal-switch'))
  })

  it('renders an error alert when the seed query fails', () => {
    seedQuery = { ...seedQuery, error: { message: 'failed' } }
    render(<SeedPhraseDialog {...baseProps} onOpenChange={vi.fn()} />)
    verify()
    expect(screen.getByText('failed')).toBeInTheDocument()
  })

  it('closes and clears the cached seed query', () => {
    const onOpenChange = vi.fn()
    render(<SeedPhraseDialog {...baseProps} onOpenChange={onOpenChange} />)
    fireEvent.click(screen.getByTestId('cancel'))
    expect(onOpenChange).toHaveBeenCalledWith(false)
    expect(removeQueries).toHaveBeenCalledWith({ queryKey: ['seed'] })
  })

  describe('auto-close timeout', () => {
    const NOW = 1_700_000_000_000

    beforeEach(() => {
      vi.useFakeTimers({ now: NOW })
      seedQuery = { ...seedQuery, data: ['word1', 'word2'], dataUpdatedAt: NOW }
    })

    afterEach(() => {
      vi.useRealTimers()
    })

    it('keeps the seed phrase visible until the timeout expires', () => {
      render(<SeedPhraseDialog {...baseProps} onOpenChange={vi.fn()} />)
      verify()

      advance(baseProps.autoCloseTimeout - 1_000)

      expect(screen.getByText('settings.seed_modal.title')).toBeInTheDocument()
      expect(screen.getByText('1s')).toBeInTheDocument()
    })

    it('locks back to password verification and resets reveal state once the timeout expires', () => {
      const onOpenChange = vi.fn()
      render(<SeedPhraseDialog {...baseProps} onOpenChange={onOpenChange} />)
      verify()

      expect(screen.getByTestId('seed-grid')).toHaveAttribute('data-masked', 'true')
      fireEvent.click(screen.getByTestId('reveal-switch'))
      expect(screen.getByTestId('seed-grid')).toHaveAttribute('data-masked', 'false')

      advance(baseProps.autoCloseTimeout + 500)

      expect(screen.queryByText('settings.seed_modal.title')).not.toBeInTheDocument()
      expect(screen.getByText('settings.seed_modal.verification.title')).toBeInTheDocument()
      // the dialog falls back to the password step instead of closing
      expect(onOpenChange).not.toHaveBeenCalled()

      // re-verifying after timeout must start with the seed phrase masked again
      verify()
      expect(screen.getByTestId('seed-grid')).toHaveAttribute('data-masked', 'true')
    })
  })
})
