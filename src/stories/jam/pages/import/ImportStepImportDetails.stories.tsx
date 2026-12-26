import type { Meta, StoryObj } from '@storybook/react-vite'
import { ImportStepImportDetails } from '@/components/import/ImportStepImportDetails'
import { JM_GAPLIMIT_DEFAULT } from '@/constants/jm'
import { DUMMY_SEED_PHRASE, SEGWIT_ACTIVATION_BLOCK } from '@/lib/utils'

const meta: Meta<typeof ImportStepImportDetails> = {
  title: 'Page/Import/ImportStepImportDetails',
  component: ImportStepImportDetails,
  tags: ['autodocs'],
  args: {
    mode: 'onChange',
    walletSessionInfo: { loaded: true, active: false },
    rescanning: false,
    onSubmit: async () => alert('Submit clicked!'),
    onBack: async () => alert('Back clicked!'),
  },
}
export default meta

type Story = StoryObj<typeof ImportStepImportDetails>

export const Default: Story = {
  args: {},
}

export const WithInvalidMnemonicPhrase: Story = {
  args: {
    mode: 'all',
    initialValues: {
      mnemonicPhrase: 'invalid mnemonic',
      blockheight: SEGWIT_ACTIVATION_BLOCK,
      gaplimit: JM_GAPLIMIT_DEFAULT,
    },
  },
}

export const WithValidMnemonicPhrase: Story = {
  args: {
    mode: 'all',
    initialValues: {
      mnemonicPhrase: DUMMY_SEED_PHRASE.join(' '),
      blockheight: SEGWIT_ACTIVATION_BLOCK,
      gaplimit: JM_GAPLIMIT_DEFAULT,
    },
  },
}

export const WithActiveSession: Story = {
  args: {
    walletSessionInfo: { loaded: true, active: true, walletFileName: 'Satoshi.jmdat' },
  },
}

export const WithActiveRescan: Story = {
  args: {
    walletSessionInfo: { loaded: true, active: false },
    rescanning: true,
  },
}
