import type { ReactNode } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { OFFER_FEE_BANDS } from '@/constants/jam'
import { OrderbookChart } from './OrderbookChart'
import type { OrderTableEntry } from './OrderbookTable'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, options?: Record<string, unknown>) => key + (options ? ' ' + JSON.stringify(options) : ''),
  }),
}))

vi.mock('@/components/ui/tooltip', () => ({
  TooltipProvider: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  Tooltip: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  TooltipTrigger: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  TooltipContent: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
}))

const offer = (
  counterparty: string,
  feeValue: number | string,
  type: 'relative' | 'absolute',
  bondValue = 1,
): OrderTableEntry =>
  ({
    counterparty,
    type: { isAbsolute: type === 'absolute', isRelative: type === 'relative' },
    fee: { value: Number(feeValue), wireValue: feeValue },
    bondValue: { value: bondValue },
  }) as unknown as OrderTableEntry

describe('OrderbookChart', () => {
  it('renders nothing when entries are empty', () => {
    const { container } = render(<OrderbookChart entries={[]} />)
    expect(container.firstChild).toBeNull()
  })

  it('quantizes the cheapest offer per bonded maker and switches fee modes', async () => {
    const user = userEvent.setup()
    render(
      <OrderbookChart
        entries={[
          offer('alice', OFFER_FEE_BANDS.relative.at(2)!, 'relative'),
          offer('alice', OFFER_FEE_BANDS.relative.at(3)!, 'relative'),
          offer('bob', 0.00009, 'relative'),
          offer('mallory', OFFER_FEE_BANDS.relative.at(2)!, 'relative', 0),
          offer('dave', 0.2, 'relative'),
          offer('erin', OFFER_FEE_BANDS.absolute.at(0)!, 'absolute'),
          offer('carol', OFFER_FEE_BANDS.absolute.at(1)!, 'absolute', 0),
        ]}
      />,
    )

    expect(screen.getByText('orderbook.chart_exact_summary {"exact":1,"total":3}')).toBeInTheDocument()
    expect(
      screen.getByRole('button', {
        name: 'orderbook.chart_tooltip {"fee":"0.01%","exact":1,"near":1}',
      }),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'orderbook.chart_tooltip_above {"count":1}' })).toBeInTheDocument()
    expect(screen.getAllByText('10%+').length).toBeGreaterThan(0)

    await user.click(screen.getByRole('button', { name: 'orderbook.chart_absolute_offers' }))

    expect(screen.getByText('orderbook.chart_exact_summary {"exact":1,"total":1}')).toBeInTheDocument()
    expect(
      screen.getByRole('button', {
        name: 'orderbook.chart_tooltip {"fee":"0","exact":1,"near":0}',
      }),
    ).toBeInTheDocument()
    expect(screen.getByText('orderbook.chart_absolute_axis')).toBeInTheDocument()
  })
  it('separates valid decimal quotes that collapse to the same Number at a grid boundary', () => {
    const below = '0.000099999999999999999'
    const exact = '1.000000e-4'
    const above = '0.000100000000000000001'
    expect([below, exact, above].map(Number)).toEqual([0.0001, 0.0001, 0.0001])

    render(
      <OrderbookChart
        entries={[
          offer('above', above, 'relative'),
          offer('exact', exact, 'relative'),
          offer('below', below, 'relative'),
          offer('multiple', above, 'relative'),
          offer('multiple', below, 'relative'),
        ]}
      />,
    )

    expect(screen.getByText('orderbook.chart_exact_summary {"exact":1,"total":4}')).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'orderbook.chart_tooltip {"fee":"0.01%","exact":1,"near":2}' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'orderbook.chart_tooltip {"fee":"0.02%","exact":0,"near":1}' }),
    ).toBeInTheDocument()
  })
})
