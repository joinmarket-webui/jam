import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { FeeConfigErrorAlert } from './FeeConfigErrorAlert'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, options?: { reason?: string }) => (options?.reason ? `${key}:${options.reason}` : key),
  }),
}))

describe('FeeConfigErrorAlert', () => {
  it('reports missing max fees with a button to the fee config', () => {
    render(<FeeConfigErrorAlert onOpenFeeConfig={vi.fn()} />)

    expect(screen.getByText('send.taker_error_message_max_fees_config_missing')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'settings.show_fee_config' })).toBeInTheDocument()
  })

  it('reports a failed load with its reason instead of missing max fees', () => {
    render(<FeeConfigErrorAlert onOpenFeeConfig={vi.fn()} loadError={new Error('backend down')} />)

    expect(screen.getByText('settings.fees.error_loading_fee_config_failed:backend down')).toBeInTheDocument()
    expect(screen.queryByText('send.taker_error_message_max_fees_config_missing')).not.toBeInTheDocument()
    // values that could not be loaded must not be edited and saved
    expect(screen.queryByRole('button', { name: 'settings.show_fee_config' })).not.toBeInTheDocument()
  })

  it('offers to retry a failed load', () => {
    const onRetry = vi.fn()
    render(<FeeConfigErrorAlert onOpenFeeConfig={vi.fn()} loadError={new Error('backend down')} onRetry={onRetry} />)

    fireEvent.click(screen.getByRole('button', { name: 'global.retry' }))

    expect(onRetry).toHaveBeenCalledOnce()
  })
})
