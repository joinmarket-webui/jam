import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { JamDisplayContextProvider } from '@/context/JamDisplayContextProvider'
import type { Utxo } from '@/hooks/useQueryUtxos'
import { UtxoSelectionDialog } from './UtxoSelectionDialog'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}))

// one more than fits on the first page
const tableEntries = Array.from({ length: 26 }, (_, index) => ({
  utxo: {
    utxo: `txid-${index}:0`,
    address: `bcrt1qaddress-${index}`,
    value: 10_000 + index,
    confirmations: 5,
    frozen: false,
    mixdepth: 0,
  } as Utxo,
  tags: [],
}))

const renderDialog = () => {
  const onSubmit = vi.fn().mockResolvedValue(undefined)
  render(
    <JamDisplayContextProvider>
      <UtxoSelectionDialog
        open={true}
        isSubmitting={false}
        selectedCount={0}
        filter=""
        tableEntries={tableEntries}
        onOpenChange={vi.fn()}
        onFilterChange={vi.fn()}
        onRowSelectionChange={vi.fn()}
        onSubmit={onSubmit}
      />
    </JamDisplayContextProvider>,
  )
  return { onSubmit }
}

// submitting the dialog freezes all unselected utxos, hence only the accept button must do so
describe('UtxoSelectionDialog with the utxos table', () => {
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

  it('shows the details of a utxo without submitting', async () => {
    const user = userEvent.setup()
    const { onSubmit } = renderDialog()

    await user.click(screen.getAllByRole('button', { name: 'jar_details.utxo_list.row_button_details' })[0])

    expect(screen.getByText(/"utxo": "txid-0:0"/)).toBeInTheDocument()
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('changes the page without submitting', async () => {
    const user = userEvent.setup()
    const { onSubmit } = renderDialog()
    expect(screen.getByText('1-25 of 26')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '2' }))

    expect(screen.getByText('26-26 of 26')).toBeInTheDocument()
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('submits via the accept button', async () => {
    const user = userEvent.setup()
    const { onSubmit } = renderDialog()

    await user.click(screen.getByRole('button', { name: 'modal.confirm_button_accept' }))

    expect(onSubmit).toHaveBeenCalledOnce()
  })
})
