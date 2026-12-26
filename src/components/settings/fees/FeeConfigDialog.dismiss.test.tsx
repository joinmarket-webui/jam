import { useState } from 'react'
import type { ReactNode } from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { useFeeConfigValidation } from '@/hooks/useFeeConfigValidation'
import { FeeConfigDialog } from './FeeConfigDialog'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
  Trans: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}))

vi.mock('@tanstack/react-query', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@tanstack/react-query')>()),
  useMutation: () => ({ mutateAsync: vi.fn() }),
}))

vi.mock('@/hooks/useApiClient', () => ({ useApiClient: () => ({}) }))

const feeConfigValidation = {
  feeConfigValues: {
    txFeeFactor: 0.2,
    maxSweepFeeChangeFactor: 0.8,
    maxCjAbsoluteFee: 500,
    maxCjRelativeFee: 0.001,
    txFee: { txFeeUnit: 'blocks', txFeeInBlocks: 3 },
  },
  isLoading: false,
} as unknown as ReturnType<typeof useFeeConfigValidation>

// like the pages using the dialog: always mounted, only `open` changes
const Page = () => {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button onClick={() => setOpen(true)}>open dialog</button>
      <FeeConfigDialog
        walletFileName="test.jmdat"
        feeConfigValidation={feeConfigValidation}
        open={open}
        onOpenChange={setOpen}
      />
    </>
  )
}

const cancel = () => fireEvent.click(screen.getByText('global.cancel'))
const pressEscape = () => fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })

describe('FeeConfigDialog dismissal', () => {
  it.each([
    ['collaborator fees on cancel', 'title_max_cj_fee_settings', 'label_max_cj_fee_abs', 500, cancel],
    ['collaborator fees on escape', 'title_max_cj_fee_settings', 'label_max_cj_fee_abs', 500, pressEscape],
    ['mining fees on cancel', 'title_general_fee_settings', 'label_tx_fees_factor', 20, cancel],
  ])('discards changed %s', async (_, section, label, value, dismiss) => {
    render(<Page />)
    fireEvent.click(screen.getByText('open dialog'))
    fireEvent.click(await screen.findByText(`settings.fees.${section}`))
    const input = await screen.findByLabelText(`settings.fees.${label}`)
    expect(input).toHaveValue(value)

    fireEvent.change(input, { target: { value: '42' } })
    expect(input).toHaveValue(42)
    dismiss()
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

    fireEvent.click(screen.getByText('open dialog'))
    expect(await screen.findByLabelText(`settings.fees.${label}`)).toHaveValue(value)
  })
})
