import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { OFFER_FEE_ABS_DEFAULT, OFFER_MINSIZE_DEFAULT } from '@/constants/jam'
import type { Utxo } from '@/hooks/useQueryUtxos'
import { EarnForm } from './EarnForm'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}))

vi.mock('@/components/dev/DevBadge', () => ({
  DevBadge: ({ className }: { className?: string }) => <span className={className}>dev-badge</span>,
}))

vi.mock('@/components/ui/jam/Balance', () => ({
  Balance: ({ valueString }: { valueString: string }) => <span>{valueString}</span>,
}))

vi.mock('@/context/JamDisplayContext', () => ({
  useJamDisplayContext: () => ({ isPrivate: false, hiddenAmountPlaceholder: '*****' }),
}))

describe('EarnForm', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubGlobal(
      'ResizeObserver',
      class ResizeObserver {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    )
  })

  it('submits the default free-fee offer values', async () => {
    const user = userEvent.setup()
    const onSubmit = vi.fn()

    render(
      <EarnForm isWaitingMakerStart={false} offerMinsizeMax={100_000_000} onSubmit={onSubmit} fidelityBonds={[]} />,
    )

    await user.click(screen.getByRole('button', { name: 'earn.button_start' }))

    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        offerAbsoluteFee: OFFER_FEE_ABS_DEFAULT,
        offerMinAmount: OFFER_MINSIZE_DEFAULT,
        offerType: '__free',
      }),
      expect.anything(),
    )
  })

  it('verifies offer with fees cannot be submitted without Fidelity Bond', async () => {
    const user = userEvent.setup()
    const onSubmit = vi.fn()

    render(
      <EarnForm isWaitingMakerStart={false} offerMinsizeMax={100_000_000} onSubmit={onSubmit} fidelityBonds={[]} />,
    )

    expect(screen.queryByLabelText('earn.label_abs_fee')).not.toBeInTheDocument()

    await user.click(screen.getByLabelText('earn.radio_abs_offer_label'))

    expect(screen.getByLabelText('earn.label_abs_fee')).toBeInTheDocument()

    await user.clear(screen.getByLabelText('earn.label_abs_fee'))
    await user.type(screen.getByLabelText('earn.label_abs_fee'), String(21))

    await user.click(screen.getByRole('button', { name: 'earn.button_start' }))

    expect(await screen.findByText('earn.feedback_invalid_offer_type_bondless_maker')).toBeInTheDocument()

    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('switches to absolute fees and submits the edited values', async () => {
    const user = userEvent.setup()
    const onSubmit = vi.fn()

    render(
      <EarnForm
        isWaitingMakerStart={false}
        offerMinsizeMax={100_000_000}
        onSubmit={onSubmit}
        fidelityBonds={[
          {
            utxo: 'txid:0',
          } as unknown as Utxo,
        ]}
      />,
    )

    expect(screen.queryByLabelText('earn.label_abs_fee')).not.toBeInTheDocument()

    await user.click(screen.getByLabelText('earn.radio_abs_offer_label'))

    expect(screen.getByLabelText('earn.label_abs_fee')).toBeInTheDocument()

    await user.clear(screen.getByLabelText('earn.label_abs_fee'))
    await user.type(screen.getByLabelText('earn.label_abs_fee'), String(21))

    await user.click(screen.getByRole('button', { name: 'earn.earn_options' }))

    await user.clear(screen.getByLabelText('earn.label_min_amount_input'))
    await user.type(screen.getByLabelText('earn.label_min_amount_input'), String(50_000))

    await user.click(screen.getByRole('button', { name: 'earn.button_start' }))

    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        offerMinAmount: 50_000,
        offerAbsoluteFee: 21,
        offerType: 'sw0absoffer',
      }),
      expect.anything(),
    )
  })

  it('switches to relative fees and submits the edited values', async () => {
    const user = userEvent.setup()
    const onSubmit = vi.fn()

    render(
      <EarnForm
        isWaitingMakerStart={false}
        offerMinsizeMax={100_000_000}
        onSubmit={onSubmit}
        fidelityBonds={[
          {
            utxo: 'txid:0',
          } as unknown as Utxo,
        ]}
      />,
    )

    expect(screen.queryByLabelText('earn.label_rel_fee')).not.toBeInTheDocument()

    await user.click(screen.getByLabelText('earn.radio_rel_offer_label'))

    expect(screen.getByLabelText('earn.label_rel_fee')).toBeInTheDocument()

    await user.clear(screen.getByLabelText('earn.label_rel_fee'))
    await user.type(screen.getByLabelText('earn.label_rel_fee'), String(0.5))

    await user.click(screen.getByRole('button', { name: 'earn.earn_options' }))

    await user.clear(screen.getByLabelText('earn.label_min_amount_input'))
    await user.type(screen.getByLabelText('earn.label_min_amount_input'), String(50_000))

    await user.click(screen.getByRole('button', { name: 'earn.button_start' }))

    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        offerMinAmount: 50_000,
        offerRelativeFeeInPercent: 0.5,
        offerType: 'sw0reloffer',
      }),
      expect.anything(),
    )
  })

  it('shows validation feedback when the minimum amount exceeds available funds', async () => {
    const user = userEvent.setup()
    const onSubmit = vi.fn()

    render(<EarnForm isWaitingMakerStart={false} offerMinsizeMax={1} onSubmit={onSubmit} fidelityBonds={[]} />)

    await user.click(screen.getByRole('button', { name: 'earn.earn_options' }))

    await user.click(screen.getByRole('button', { name: 'earn.button_start' }))

    expect(await screen.findByText('earn.feedback_invalid_min_amount_insufficient_funds')).toBeInTheDocument()
    expect(onSubmit).not.toHaveBeenCalled()
  })

  // the maker reserves 27_301 sats and needs a maximum amount greater than the minimum amount
  it.each([
    { balance: 100_000 + 27_302, submits: true },
    { balance: 100_000 + 27_301, submits: false },
  ])('checks if a jar with $balance sats is sufficient for a free offer', async ({ balance, submits }) => {
    const user = userEvent.setup()
    const onSubmit = vi.fn()

    render(<EarnForm isWaitingMakerStart={false} offerMinsizeMax={balance} onSubmit={onSubmit} fidelityBonds={[]} />)

    await user.click(screen.getByRole('button', { name: 'earn.earn_options' }))
    await user.click(screen.getByRole('button', { name: 'earn.button_start' }))

    if (submits) {
      expect(onSubmit).toHaveBeenCalled()
    } else {
      expect(await screen.findByText('earn.feedback_invalid_min_amount_range')).toBeInTheDocument()
      expect(onSubmit).not.toHaveBeenCalled()
    }
  })

  // the fee is paid to the maker, hence the maximum amount is greater than for free offers
  it.each([
    { type: 'abs', fee: 0, balance: 110_000, max: 82_698 },
    { type: 'abs', fee: 250, balance: 110_000, max: 82_948 },
    { type: 'abs', fee: 50_000, balance: 110_000, max: 110_000 },
    { type: 'rel', fee: 0.03, balance: 110_000, max: 82_722 },
    { type: 'rel', fee: 5, balance: 110_000, max: 87_050 },
    { type: 'rel', fee: 5, balance: 127_301, max: 105_262 },
  ])('limits the minimum amount to $max with $balance sats (fee type: $type, fee: $fee)', async (testCase) => {
    const { type, fee, balance, max } = testCase
    const user = userEvent.setup()
    const onSubmit = vi.fn()

    render(
      <EarnForm
        isWaitingMakerStart={false}
        offerMinsizeMax={balance}
        onSubmit={onSubmit}
        fidelityBonds={[{} as Utxo]}
        enableCustomEarnFeeValues={true}
      />,
    )

    await user.click(screen.getByRole('radio', { name: `earn.radio_${type}_offer_label` }))
    const feeInput = screen.getByLabelText(`earn.label_${type}_fee`)
    await user.clear(feeInput)
    await user.type(feeInput, String(fee))

    await user.click(screen.getByRole('button', { name: 'earn.earn_options' }))
    const minAmountInput = screen.getByLabelText('earn.label_min_amount_input')

    await user.clear(minAmountInput)
    await user.type(minAmountInput, String(max + 1))
    await user.click(screen.getByRole('button', { name: 'earn.button_start' }))
    expect(await screen.findByText('earn.feedback_invalid_min_amount_range')).toBeInTheDocument()
    expect(minAmountInput).toHaveAttribute('max', String(max))
    expect(onSubmit).not.toHaveBeenCalled()

    await user.clear(minAmountInput)
    await user.type(minAmountInput, String(max))
    await user.click(screen.getByRole('button', { name: 'earn.button_start' }))
    await waitFor(() => expect(onSubmit).toHaveBeenCalledOnce())
  })

  // there is separate feedback for an invalid fee
  it.each([
    { type: 'abs', fee: '20000.5' },
    { type: 'abs', fee: '-20000' },
    { type: 'rel', fee: '200' },
    { type: 'rel', fee: '-5' },
  ])('ignores an invalid fee in the limit of the minimum amount (fee type: $type, fee: $fee)', async (testCase) => {
    const { type, fee } = testCase
    const user = userEvent.setup()

    render(
      <EarnForm
        isWaitingMakerStart={false}
        offerMinsizeMax={110_000}
        onSubmit={vi.fn()}
        fidelityBonds={[{} as Utxo]}
        enableCustomEarnFeeValues={true}
      />,
    )

    await user.click(screen.getByRole('radio', { name: `earn.radio_${type}_offer_label` }))
    const feeInput = screen.getByLabelText(`earn.label_${type}_fee`)
    await user.clear(feeInput)
    await user.type(feeInput, fee)
    await user.click(screen.getByRole('button', { name: 'earn.earn_options' }))

    expect(screen.getByLabelText('earn.label_min_amount_input')).toHaveAttribute('max', '82698')
  })

  it('updates the feedback of the minimum amount when the limit changes', async () => {
    const user = userEvent.setup()
    const props = { isWaitingMakerStart: false, onSubmit: vi.fn(), fidelityBonds: [{} as Utxo] }

    // sufficient for the default minimum amount with an absolute fee of 200 sats, but not with 100 sats
    const { rerender } = render(<EarnForm {...props} offerMinsizeMax={OFFER_MINSIZE_DEFAULT + 27_302 - 200} />)

    await user.click(screen.getByRole('button', { name: 'earn.earn_options' }))
    await user.click(screen.getByRole('button', { name: 'earn.button_start' }))
    expect(await screen.findByText('earn.feedback_invalid_min_amount_range')).toBeInTheDocument()

    await user.click(screen.getByRole('radio', { name: 'earn.radio_abs_offer_label' }))
    await user.click(screen.getByRole('button', { name: '200' }))
    await waitFor(() => expect(screen.queryByText('earn.feedback_invalid_min_amount_range')).not.toBeInTheDocument())

    await user.click(screen.getByRole('button', { name: '100' }))
    expect(await screen.findByText('earn.feedback_invalid_min_amount_range')).toBeInTheDocument()

    rerender(<EarnForm {...props} offerMinsizeMax={OFFER_MINSIZE_DEFAULT + 27_302 - 100} />)
    await waitFor(() => expect(screen.queryByText('earn.feedback_invalid_min_amount_range')).not.toBeInTheDocument())
  })

  it('does not update the feedback of the minimum amount while the form is disabled', async () => {
    const user = userEvent.setup()
    const props = { isWaitingMakerStart: false, onSubmit: vi.fn(), fidelityBonds: [] }

    const { rerender } = render(<EarnForm {...props} offerMinsizeMax={OFFER_MINSIZE_DEFAULT + 27_302} />)
    await user.click(screen.getByRole('button', { name: 'earn.earn_options' }))
    await user.click(screen.getByRole('button', { name: 'earn.button_start' }))
    expect(props.onSubmit).toHaveBeenCalledOnce()

    // e.g. the balance changes while the maker is running
    await act(async () => {
      rerender(<EarnForm {...props} offerMinsizeMax={OFFER_MINSIZE_DEFAULT} disabled={true} />)
      await new Promise((resolve) => setTimeout(resolve, 50))
    })
    expect(screen.queryByText('earn.feedback_invalid_min_amount_range')).not.toBeInTheDocument()

    rerender(<EarnForm {...props} offerMinsizeMax={OFFER_MINSIZE_DEFAULT} disabled={false} />)
    expect(await screen.findByText('earn.feedback_invalid_min_amount_range')).toBeInTheDocument()
  })

  it('renders waiting state', async () => {
    // wrap in async act so react-hook-form's deferred mount validation settles
    // inside act (otherwise it updates formState after the test → act warning)
    await act(async () => {
      render(
        <EarnForm isWaitingMakerStart={true} offerMinsizeMax={100_000_000} onSubmit={vi.fn()} fidelityBonds={[]} />,
      )
      await Promise.resolve()
    })
    expect(screen.getByRole('button', { name: /earn.text_starting/ })).toBeDisabled()
  })

  it('renders disabled state', async () => {
    // wrap in async act so react-hook-form's deferred mount validation settles
    // inside act (otherwise it updates formState after the test → act warning)
    await act(async () => {
      render(
        <EarnForm
          disabled
          isWaitingMakerStart={false}
          offerMinsizeMax={100_000_000}
          onSubmit={vi.fn()}
          fidelityBonds={[]}
        />,
      )
      await Promise.resolve()
    })
    expect(screen.getByRole('button', { name: 'earn.button_start' })).toBeDisabled()
  })
})
