import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Utxo } from '@/hooks/useQueryUtxos'
import { EarnForm } from './EarnForm'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, options?: { fee?: string }) => (options?.fee === undefined ? key : `${key} ${options.fee}`.trim()),
  }),
}))

vi.mock('@/components/ui/jam/Balance', () => ({
  Balance: ({ valueString }: { valueString: string }) => <span>{valueString}</span>,
}))

vi.mock('@/context/JamDisplayContext', () => ({
  useJamDisplayContext: () => ({ isPrivate: false, hiddenAmountPlaceholder: '*****' }),
}))

const fidelityBonds = [{ utxo: 'txid:0' } as unknown as Utxo]

const setup = async (offerTypeLabel: string) => {
  const user = userEvent.setup()
  render(
    <EarnForm
      isWaitingMakerStart={false}
      offerMinsizeMax={100_000_000}
      onSubmit={vi.fn()}
      fidelityBonds={fidelityBonds}
      enableCustomEarnFeeValues
    />,
  )
  await user.click(screen.getByLabelText(offerTypeLabel))
  return user
}

describe('EarnForm fee labels', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'ResizeObserver',
      class ResizeObserver {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    )
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('shows no absolute fee in the label while the input is empty', async () => {
    const user = await setup('earn.radio_abs_offer_label')

    await user.clear(screen.getByLabelText(/^earn\.label_abs_fee/u))

    expect(screen.getByLabelText('earn.label_abs_fee')).toBeInTheDocument()
  })

  it('shows no relative fee in the label while the input is empty', async () => {
    const user = await setup('earn.radio_rel_offer_label')

    await user.clear(screen.getByLabelText(/^earn\.label_rel_fee/u))

    expect(screen.getByLabelText('earn.label_rel_fee')).toBeInTheDocument()
  })

  it('treats a typed absolute fee of zero as free', async () => {
    const user = await setup('earn.radio_abs_offer_label')
    const input = screen.getByLabelText(/^earn\.label_abs_fee/u)

    await user.clear(input)
    await user.type(input, '0')

    expect(screen.getByLabelText('earn.label_abs_fee (earn.text_abs_fee_zero)')).toBeInTheDocument()
  })
})
