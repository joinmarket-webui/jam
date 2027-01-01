import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { JamDisplayContextProvider } from '@/context/JamDisplayContextProvider'
import type { Utxo } from '@/hooks/useQueryUtxos'
import type { HistoryEntry } from '@/hooks/useQueryWalletHistory'
import { jamSettingsStore } from '@/store/jamSettingsStore'
import { JarUtxosTable } from './JarUtxosTable'
import { TxHistoryTable } from './TxHistoryTable'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}))

const utxo: Utxo = {
  utxo: 'txid-a:0',
  address: 'bcrt1qaddress',
  path: "m/84'/1'/0'/0/0",
  label: '',
  value: 123_456_789,
  tries: 0,
  tries_remaining: 3,
  external: false,
  mixdepth: 0,
  confirmations: 5,
  frozen: false,
  locktime: undefined,
}

const historyEntry: HistoryEntry = {
  timestamp: '2026-07-28T12:00:00Z',
  role: 'taker',
  txid: 'tx1',
  amount: 100_000_001,
  cj_amount: 100_000_002,
  fee_received: 100_000_003,
  txfee_contribution: 100_000_004,
  total_maker_fees_paid: 100_000_005,
  mining_fee_paid: 100_000_006,
  net_fee: -100_000_007,
  confirmations: 10,
}

const renderUtxosTable = () =>
  render(
    <JamDisplayContextProvider>
      <JarUtxosTable tableEntries={[{ utxo, tags: [] }]} pinnedEntries={[]} />
    </JamDisplayContextProvider>,
  )

const renderHistoryTable = (entry: HistoryEntry) =>
  render(
    <JamDisplayContextProvider>
      <TxHistoryTable history={[entry]} />
    </JamDisplayContextProvider>,
  )

const openDetails = async () => {
  const user = userEvent.setup()
  await user.click(screen.getByRole('button', { name: 'jar_details.utxo_list.row_button_details' }))
  return screen.getByText(/^\{/)
}

describe('details of wallet table rows in private mode', () => {
  afterEach(() => {
    jamSettingsStore.getState().clear()
  })

  it('hides the value of a utxo', async () => {
    jamSettingsStore.getState().update({ privateMode: true })

    renderUtxosTable()
    const details = await openDetails()

    expect(JSON.parse(details.textContent)).toEqual({ ...utxo, value: '*****' })
  })

  it('shows the value of a utxo when private mode is disabled', async () => {
    renderUtxosTable()
    const details = await openDetails()

    expect(JSON.parse(details.textContent)).toEqual(utxo)
  })

  it('hides the value when private mode is turned on while the details are shown', async () => {
    renderUtxosTable()
    const details = await openDetails()
    expect(details).toHaveTextContent('123456789')

    act(() => jamSettingsStore.getState().update({ privateMode: true }))

    expect(details).not.toHaveTextContent('123456789')
  })

  it('hides all amounts of a history entry', async () => {
    jamSettingsStore.getState().update({ privateMode: true })

    renderHistoryTable(historyEntry)
    const details = await openDetails()

    expect(JSON.parse(details.textContent)).toEqual({
      ...historyEntry,
      amount: '*****',
      cj_amount: '*****',
      fee_received: '*****',
      txfee_contribution: '*****',
      total_maker_fees_paid: '*****',
      mining_fee_paid: '*****',
      net_fee: '*****',
    })
  })

  it('keeps amounts that are not set', async () => {
    jamSettingsStore.getState().update({ privateMode: true })

    renderHistoryTable({ timestamp: '2026-07-28T12:00:00Z', role: 'deposit', amount: 5_000, cj_amount: null })
    const details = await openDetails()

    expect(JSON.parse(details.textContent)).toEqual({
      timestamp: '2026-07-28T12:00:00Z',
      role: 'deposit',
      amount: '*****',
      cj_amount: null,
    })
  })

  it('shows the amounts of a history entry when private mode is disabled', async () => {
    renderHistoryTable(historyEntry)
    const details = await openDetails()

    expect(JSON.parse(details.textContent)).toEqual(historyEntry)
  })
})
