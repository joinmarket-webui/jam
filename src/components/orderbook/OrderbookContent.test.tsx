import type React from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { OrderbookFidelityBond, OrderbookOffer } from '@/lib/api/orderbook'
import { withTimeZone } from '@/test/withTimeZone'
import { OrderbookContent } from './OrderbookContent'

vi.mock('react-i18next', () => {
  const t = (key: string, values?: { count: number; counterpartyCount: number }) =>
    key === 'orderbook.text_orderbook_summary' && values
      ? `${values.count} offers by ${values.counterpartyCount} counterparties`
      : key
  const i18n = { t, language: 'en', resolvedLanguage: 'en' }
  return { useTranslation: () => ({ t, i18n }) }
})

vi.mock('@/context/JamSessionInfoContext', () => ({
  useJamSessionInfoContext: () => ({
    makerInfo: { running: true, nickname: 'mock-nickname', offers: [] },
  }),
}))

vi.mock('@/components/ui/tooltip', () => ({
  Tooltip: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
  TooltipContent: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
  TooltipTrigger: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  TooltipProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}))

vi.mock('@/components/ui/jam/Balance', () => ({
  Balance: ({ valueString }: { valueString: string }) => <span data-testid="balance">{valueString}</span>,
}))

const offers = vi.hoisted(() => ({ current: [] as unknown[] }))
const fidelityBonds = vi.hoisted(() => ({ current: [] as unknown[] }))

vi.mock('@/lib/api/orderbook', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api/orderbook')>()),
  fetchOrderbook: () => Promise.resolve({ offers: offers.current, fidelitybonds: fidelityBonds.current }),
}))

const TOTAL_LIQUIDITY_LABEL = 'orderbook.market_summary_total_liquidity_label:'

const offer = (counterparty: string, oid: number, maxsize: number, minsize = 27_300): OrderbookOffer => ({
  counterparty,
  oid,
  ordertype: oid % 2 === 0 ? 'sw0reloffer' : 'sw0absoffer',
  minsize,
  maxsize,
  txfee: 0,
  cjfee: oid % 2 === 0 ? '0.0001' : 100,
  fidelity_bond_value: 0,
})

const renderWithOffers = async (value: OrderbookOffer[]) => {
  offers.current = value
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={queryClient}>
      <OrderbookContent enabled={true} />
    </QueryClientProvider>,
  )

  const row = await waitFor(() => {
    const element = screen.getByText(TOTAL_LIQUIDITY_LABEL).closest('p')
    if (!element) throw new Error('total liquidity not rendered')
    return element
  })
  return Number(row.querySelector('[data-testid="balance"]')?.textContent)
}

describe('OrderbookContent market summary', () => {
  it('clears the summary when a refresh returns no offers and updates it when offers return', async () => {
    const user = userEvent.setup()
    await renderWithOffers([offer('maker-a', 0, 1_000_000)])
    const refresh = screen.getByTitle('global.refresh')

    offers.current = []
    await user.click(refresh)
    expect(await screen.findByText('orderbook.alert_empty_orderbook')).toBeInTheDocument()
    expect(screen.queryByText('orderbook.market_summary_title')).not.toBeInTheDocument()
    expect(screen.getByText('0 offers by 0 counterparties')).toBeInTheDocument()

    offers.current = [offer('maker-b', 0, 2_000_000), offer('maker-c', 0, 3_000_000)]
    await user.click(refresh)
    expect(await screen.findByText('2 offers by 2 counterparties')).toBeInTheDocument()
    expect(screen.getByText(TOTAL_LIQUIDITY_LABEL).closest('p')).toHaveTextContent('5000000')
  })

  it('sums the maximum offer size of every maker', async () => {
    const totalLiquidity = await renderWithOffers([
      offer('maker-a', 0, 1_000_000),
      offer('maker-b', 0, 2_500_000),
      offer('maker-c', 0, 300_000),
    ])

    expect(totalLiquidity).toBe(3_800_000)
  })

  it('counts a maker advertising the same size range twice only once', async () => {
    const totalLiquidity = await renderWithOffers([
      offer('dual-offer-maker', 0, 8_388_608),
      offer('dual-offer-maker', 1, 8_388_608),
      offer('maker-b', 0, 1_000_000),
    ])

    expect(totalLiquidity).toBe(9_388_608)
  })

  it('counts a maker tiling one balance across several bands once, by its largest offer', async () => {
    const totalLiquidity = await renderWithOffers([
      offer('tiling-maker', 0, 144_912, 27_400),
      offer('tiling-maker', 1, 379_588, 144_913),
      offer('tiling-maker', 2, 979_175, 379_589),
      offer('tiling-maker', 3, 41_643_514, 979_176),
      offer('maker-b', 0, 1_000_000),
    ])

    expect(totalLiquidity).toBe(42_643_514)
  })

  it('splits offers of a dual-offer maker across the relative and absolute size range', async () => {
    const totalLiquidity = await renderWithOffers([
      offer('split-range-maker', 0, 551_777, 200_000),
      offer('split-range-maker', 1, 200_000, 30_000),
    ])

    expect(totalLiquidity).toBe(551_777)
  })
})

describe('OrderbookContent fidelity bonds', () => {
  it('shows a bond locktime as the 1st of its month, also behind UTC', async () => {
    await withTimeZone('America/New_York', async () => {
      const bond: OrderbookFidelityBond = {
        counterparty: 'bond-maker',
        amount: 100_000,
        locktime: Date.UTC(2027, 0, 1) / 1_000,
      }
      fidelityBonds.current = [bond]
      await renderWithOffers([{ ...offer('bond-maker', 0, 1_000_000), fidelity_bond_value: 42 }])

      const jan1 = new Date(2027, 0, 1).toLocaleDateString(undefined, {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      })
      const escaped = jan1.replaceAll(/[.*+?^${}()|[\]\\]/gu, String.raw`\$&`)
      expect(screen.getByText(new RegExp(String.raw`^${escaped} \(`, 'u'))).toBeInTheDocument()
    }).finally(() => {
      fidelityBonds.current = []
    })
  })
})

describe('OrderbookContent own offers', () => {
  it('offers to highlight the own offers of the maker', async () => {
    await renderWithOffers([offer('mock-nickname', 0, 1_000_000), offer('maker-b', 0, 2_500_000)])

    expect(screen.getByLabelText('orderbook.label_highlight_own_orders')).toBeInTheDocument()
  })
})
