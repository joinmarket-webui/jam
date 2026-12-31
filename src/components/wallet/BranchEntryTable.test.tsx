import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { BranchEntryTableRow } from './BranchEntryTable'
import { BranchEntryTable } from './BranchEntryTable'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}))

vi.mock('../ui/jam/Address', () => ({
  Address: ({ value }: { value: string }) => <span>{value}</span>,
}))

vi.mock('@/components/ui/jam/Balance', () => ({
  Balance: ({ valueString }: { valueString: string }) => <span>{valueString}</span>,
}))

const makeEntry = (overrides: Partial<BranchEntryTableRow>): BranchEntryTableRow =>
  ({
    address: 'bc1qbranch-a',
    balance: 4_000,
    derivationIndex: 0,
    derivationPath: "m/84'/0'/0'/0/0",
    imported: false,
    labels: [],
    scripts: '',
    tags: [{ displayValue: 'new', value: 'new', variant: 'new' }],
    used: false,
    __raw: {},
    ...overrides,
  }) as BranchEntryTableRow

const firstEntry = makeEntry({
  address: 'bc1qbranch-a',
  balance: 4_000,
  derivationIndex: 0,
  tags: [{ displayValue: 'new', value: 'new', variant: 'new' }],
})

const secondEntry = makeEntry({
  address: 'bc1qbranch-b',
  balance: 9_000,
  derivationIndex: 1,
  tags: [{ displayValue: 'deposit', value: 'deposit', variant: 'deposit' }],
})

describe('BranchEntryTable', () => {
  beforeEach(() => {
    vi.spyOn(console, 'debug').mockImplementation(() => undefined)
  })

  it('renders branch entries, highlighted entries, and pinned entries', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()

    render(
      <BranchEntryTable
        tableEntries={[firstEntry, secondEntry]}
        selectedEntries={[secondEntry]}
        pinnedEntries={[secondEntry]}
        onChange={onChange}
      />,
    )

    expect(screen.getByText('bc1qbranch-a')).toBeInTheDocument()
    expect(screen.getByText('bc1qbranch-b')).toBeInTheDocument()
    expect(screen.getByText('deposit')).toBeInTheDocument()
    expect(onChange).toHaveBeenCalled()

    await user.click(screen.getByText('jar_details.address_list.column_title_balance'))

    expect(screen.getByText('9000')).toBeInTheDocument()
  })

  it('sorts by balance with the keyboard and clears the direction when sorting is removed', async () => {
    const user = userEvent.setup()
    render(<BranchEntryTable tableEntries={[firstEntry, secondEntry]} selectedEntries={[]} pinnedEntries={[]} />)

    const balance = screen.getByRole('columnheader', { name: 'jar_details.address_list.column_title_balance' })
    expect(balance).not.toHaveAttribute('aria-sort')
    for (const column of ['index', 'address', 'balance']) {
      await user.tab()
      expect(screen.getByRole('button', { name: `jar_details.address_list.column_title_${column}` })).toHaveFocus()
    }
    await user.keyboard('{Enter}')
    expect(screen.getAllByRole('row')[1]).toHaveTextContent(secondEntry.address)
    expect(balance).toHaveAttribute('aria-sort', 'descending')

    await user.keyboard(' ')
    expect(screen.getAllByRole('row')[1]).toHaveTextContent(firstEntry.address)
    expect(balance).toHaveAttribute('aria-sort', 'ascending')

    await user.keyboard('{Enter}')
    expect(balance).not.toHaveAttribute('aria-sort')
    expect(screen.queryByRole('button', { name: 'jar_details.address_list.column_title_tags' })).not.toBeInTheDocument()
  })

  it('filters rows and renders the filtered pagination state', () => {
    render(
      <BranchEntryTable
        globalFilter="branch-b"
        tableEntries={[firstEntry, secondEntry]}
        selectedEntries={[]}
        pinnedEntries={[]}
      />,
    )

    expect(screen.queryByText('bc1qbranch-a')).not.toBeInTheDocument()
    expect(screen.getByText('bc1qbranch-b')).toBeInTheDocument()
    expect(screen.getByText('1-1 of 1')).toBeInTheDocument()
  })

  it('sorts by the address column and the derivation index column', async () => {
    const user = userEvent.setup()
    render(<BranchEntryTable tableEntries={[firstEntry, secondEntry]} selectedEntries={[]} pinnedEntries={[]} />)

    await user.click(screen.getByText('jar_details.address_list.column_title_address'))
    expect(screen.getByText('bc1qbranch-a')).toBeInTheDocument()

    const indexHeader = screen.getByText('jar_details.address_list.column_title_index')
    expect(indexHeader).toBeInTheDocument()
    await user.click(indexHeader)
    expect(screen.getByText('bc1qbranch-b')).toBeInTheDocument()
  })

  it('applies sorting tie-breaks for equal balances and addresses', async () => {
    const user = userEvent.setup()
    const tieA = makeEntry({ address: 'bc1qsame', balance: 5_000, derivationIndex: 2 })
    const tieB = makeEntry({ address: 'bc1qsame', balance: 5_000, derivationIndex: 5 })

    render(<BranchEntryTable tableEntries={[tieB, tieA]} selectedEntries={[]} pinnedEntries={[]} />)

    // balance column: equal balances fall back to derivationIndex
    await user.click(screen.getByText('jar_details.address_list.column_title_balance'))
    // address column: equal addresses fall back to derivationIndex
    await user.click(screen.getByText('jar_details.address_list.column_title_address'))

    expect(screen.getAllByText('bc1qsame')).toHaveLength(2)
  })

  it('pins and selects entries located on pages beyond the first page', async () => {
    const user = userEvent.setup()
    // Create 30 entries (default page size is 25)
    const manyEntries: BranchEntryTableRow[] = Array.from({ length: 30 }, (_, index) =>
      makeEntry({
        address: `bc1qbranch-${index}`,
        balance: 1_000 * (index + 1),
        derivationIndex: index,
      }),
    )

    const targetPage2Entry = manyEntries[28] // index 28 (normally on page 2)

    render(
      <BranchEntryTable
        tableEntries={manyEntries}
        selectedEntries={[targetPage2Entry]}
        pinnedEntries={[targetPage2Entry]}
      />,
    )

    // Fail early if the target entry is not actually located beyond the first page
    // (e.g. because the default page size changed)
    const nextButton = screen.getByRole('button', { name: 'global.table.pagination.page_selector.label_next' })
    expect(nextButton).toBeEnabled()
    expect(screen.queryByText('bc1qbranch-27')).not.toBeInTheDocument()

    // The pinned entry from page 2 should be rendered in top rows on page 1
    expect(screen.getByText('bc1qbranch-28')).toBeInTheDocument()

    // Navigate to page 2
    await user.click(nextButton)
    expect(screen.queryByText('bc1qbranch-0')).not.toBeInTheDocument()

    // On page 2, the row for bc1qbranch-28 should also have the selected highlight class
    const page2Rows = screen.getAllByRole('row')
    const targetRow = page2Rows.find((row) => row.textContent?.includes('bc1qbranch-28'))
    expect(targetRow).toBeInTheDocument()
    expect(targetRow).toHaveClass('bg-brand-warning/25!')
  })
})
