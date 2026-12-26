import type React from 'react'
import { StrictMode } from 'react'
import '@testing-library/jest-dom/vitest'
import { render, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { JamDisplayContextProvider } from '@/context/JamDisplayContextProvider'
import { jamSettingsStore } from '@/store/jamSettingsStore'
import { withRuntimeLocale } from '@/test/withRuntimeLocale'
import { OrderbookTable, type OrderTableEntry } from './OrderbookTable'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}))

vi.mock('@/components/ui/tooltip', () => ({
  Tooltip: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
  TooltipContent: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
  TooltipTrigger: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}))

vi.mock('@/components/ui/jam/TablePagination', () => ({
  TablePagination: () => null,
}))

const entry: OrderTableEntry = {
  bondValue: { amount: 0, displayValue: '0', value: 0 },
  counterparty: 'maker-a',
  fee: { displayValue: '250', value: 250 },
  maximumSize: '200000',
  minerFeeContribution: '0',
  minimumSize: '5000',
  orderId: '0',
  type: {
    badgeColor: 'default',
    displayValue: 'absolute',
    isAbsolute: true,
    isRelative: false,
    tooltip: 'Native SW Absolute Fee',
    value: 'sw0absoffer',
  },
}

// orderbook values are public market data and must stay readable in private mode (see issue #1453)
describe('OrderbookTable in private mode', () => {
  beforeEach(() => {
    jamSettingsStore.getState().update({ currencyUnit: 'sats', privateMode: true, addressChunking: true })
  })

  afterEach(() => {
    jamSettingsStore.getState().clear()
  })

  it('shows orderbook balances even though private mode is enabled', async () => {
    await withRuntimeLocale('en-US', async () => {
      render(
        <StrictMode>
          <JamDisplayContextProvider>
            <OrderbookTable tableEntries={[entry]} selectedEntries={[]} pinnedEntries={[]} />
          </JamDisplayContextProvider>
        </StrictMode>,
      )

      // absolute fee, min size and max size render as plain sats values,
      // not the private-mode mask
      await waitFor(() => {
        expect(document.querySelector('[data-raw-value="250"]')).toBeInTheDocument()
      })
      await waitFor(() => {
        expect(document.querySelector('[data-raw-value="5000"]')).toBeInTheDocument()
      })
      await waitFor(() => {
        expect(document.querySelector('[data-raw-value="200000"]')).toBeInTheDocument()
      })
    })
  })
})
