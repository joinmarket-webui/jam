import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { WalletInfoApiObject } from '@/hooks/useQueryDisplayWallet'
import type { WalletFileName } from '@/lib/utils'
import { SignMessageDialog } from './SignMessageDialog'

const WALLET_FILE_NAME: WalletFileName = 'wallet.jmdat'
const ADDRESS_0 = 'bcrt1qaddress0'
const ADDRESS_1 = 'bcrt1qaddress1'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))

vi.mock('@/hooks/useApiClient', () => ({
  useApiClient: () => ({}),
}))

vi.mock('@/hooks/useQueryDisplayWallet', () => ({
  useQueryDisplayWallet: () => ({
    walletInfo: {
      accounts: [
        {
          branches: [
            {
              entries: [
                { address: ADDRESS_0, hd_path: "m/84'/1'/0'/0/0" },
                { address: ADDRESS_1, hd_path: "m/84'/1'/0'/0/1" },
              ],
            },
          ],
        },
      ],
    } as unknown as WalletInfoApiObject,
  }),
}))

const setup = () => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <SignMessageDialog open={true} onOpenChange={vi.fn()} walletFileName={WALLET_FILE_NAME} />
    </QueryClientProvider>,
  )
  return {
    user: userEvent.setup(),
    addressInput: screen.getByLabelText('settings.sign_message_modal.label_address'),
    select: screen.getByRole('combobox'),
  }
}

const selectAddress = async (user: ReturnType<typeof userEvent.setup>, address: string) => {
  await user.click(screen.getByRole('combobox'))
  await user.click(await screen.findByRole('option', { name: address }))
}

// Uses the real select component: it only reports a selection if the value changes.
describe('SignMessageDialog address select', () => {
  beforeEach(() => {
    // not implemented by jsdom but used by the select component
    HTMLElement.prototype.hasPointerCapture = () => false
    HTMLElement.prototype.scrollIntoView = () => {}
  })

  afterEach(() => {
    Reflect.deleteProperty(HTMLElement.prototype, 'hasPointerCapture')
    Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView')
  })

  it('can select the same address again after a reset', async () => {
    const { user, addressInput, select } = setup()

    await selectAddress(user, ADDRESS_0)
    expect(addressInput).toHaveValue(ADDRESS_0)
    expect(select).toHaveTextContent(ADDRESS_0)

    await user.click(screen.getByRole('button', { name: 'settings.sign_message_modal.button_reset' }))
    expect(addressInput).toHaveValue('')
    expect(select).toHaveTextContent('settings.sign_message_modal.select_from_wallet')

    await selectAddress(user, ADDRESS_0)
    expect(addressInput).toHaveValue(ADDRESS_0)
  })

  it('does not show a selected address that differs from the entered one', async () => {
    const { user, addressInput, select } = setup()

    await selectAddress(user, ADDRESS_0)
    await user.type(addressInput, '0')

    expect(addressInput).toHaveValue(`${ADDRESS_0}0`)
    expect(select).toHaveTextContent('settings.sign_message_modal.select_from_wallet')

    await selectAddress(user, ADDRESS_0)
    expect(addressInput).toHaveValue(ADDRESS_0)
    expect(select).toHaveTextContent(ADDRESS_0)
  })
})
