import type { Meta, StoryObj } from '@storybook/react-vite'
import { ImportStepWalletDetails } from '@/components/import/ImportStepWalletDetails'

const meta: Meta<typeof ImportStepWalletDetails> = {
  title: 'Page/Import/ImportStepWalletDetails',
  component: ImportStepWalletDetails,
  tags: ['autodocs'],
  args: {
    mode: 'onChange',
    walletSessionInfo: { loaded: true, active: false },
    rescanning: false,
    onSubmit: async () => alert('Submit clicked!'),
    submitButtonText: () => 'Submit',
  },
}
export default meta

type Story = StoryObj<typeof ImportStepWalletDetails>

export const Default: Story = {
  args: {
    wallets: ['test.jmdat', 'Satoshi.jmdat'],
  },
}

export const WithActiveSession: Story = {
  args: {
    wallets: [],
    walletSessionInfo: { loaded: true, active: true, walletFileName: 'Satoshi.jmdat' },
  },
}

export const WithActiveRescan: Story = {
  args: {
    wallets: [],
    walletSessionInfo: { loaded: true, active: false },
    rescanning: true,
  },
}
