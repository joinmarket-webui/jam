import type { Meta, StoryObj } from '@storybook/react-vite'
import { CreateStepWalletDetails } from '@/components/create/CreateStepWalletDetails'

const meta: Meta<typeof CreateStepWalletDetails> = {
  title: 'Page/Create/CreateStepWalletDetails',
  component: CreateStepWalletDetails,
  tags: ['autodocs'],
  args: {
    mode: 'onChange',
    walletSessionInfo: { loaded: true, active: false },
    onSubmit: async () => alert('Submit clicked!'),
    submitButtonText: () => 'Submit',
  },
}
export default meta

type Story = StoryObj<typeof CreateStepWalletDetails>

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
