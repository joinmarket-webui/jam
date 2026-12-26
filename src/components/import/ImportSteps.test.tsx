import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import type { WalletSessionInfo } from '@/context/JamSessionInfoContext'
import { CreateStepWalletDetails } from '../create/CreateStepWalletDetails'
import { ImportStepImportDetails } from './ImportStepImportDetails'
import { ImportStepWalletDetails } from './ImportStepWalletDetails'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))

vi.mock('../create/OtherWalletActiveAlert', () => ({
  OtherWalletActiveAlert: ({ walletFileName }: { walletFileName?: string }) => (
    <div>other-wallet-active:{walletFileName ?? 'unknown'}</div>
  ),
}))

vi.mock('./RescanActiveAlert', () => ({
  RescanActiveAlert: () => <div>rescan-active</div>,
}))

vi.mock('../create/CreateWalletForm', () => ({
  CreateWalletForm: () => <div>create-wallet-form</div>,
}))

vi.mock('./ImportDetailsForm', () => ({
  ImportDetailsForm: ({ blockHeight }: { blockHeight?: number }) => (
    <div>import-details-form:{String(blockHeight)}</div>
  ),
}))

const NO_WALLET_SESSION: WalletSessionInfo = { loaded: true, active: false }
const ACTIVE_WALLET_SESSION: WalletSessionInfo = { loaded: true, active: true, walletFileName: 'Satoshi.jmdat' }

const formProps = { wallets: [], onSubmit: vi.fn(), submitButtonText: () => 'submit' }

describe('CreateStepWalletDetails', () => {
  it('shows the form without an active wallet session', () => {
    render(<CreateStepWalletDetails walletSessionInfo={NO_WALLET_SESSION} {...formProps} />, { wrapper: MemoryRouter })
    expect(screen.getByText('create-wallet-form')).toBeInTheDocument()
  })

  it('names the active wallet instead of showing the form', () => {
    render(<CreateStepWalletDetails walletSessionInfo={ACTIVE_WALLET_SESSION} {...formProps} />, {
      wrapper: MemoryRouter,
    })
    expect(screen.getByText('other-wallet-active:Satoshi.jmdat')).toBeInTheDocument()
    expect(screen.queryByText('create-wallet-form')).not.toBeInTheDocument()
  })
})

describe('ImportStepWalletDetails', () => {
  it('names the active wallet instead of showing the form', () => {
    render(<ImportStepWalletDetails walletSessionInfo={ACTIVE_WALLET_SESSION} rescanning={false} {...formProps} />, {
      wrapper: MemoryRouter,
    })
    expect(screen.getByText('other-wallet-active:Satoshi.jmdat')).toBeInTheDocument()
    expect(screen.queryByText('create-wallet-form')).not.toBeInTheDocument()
  })

  it('reports a running rescan instead of showing the form', () => {
    render(<ImportStepWalletDetails walletSessionInfo={NO_WALLET_SESSION} rescanning {...formProps} />, {
      wrapper: MemoryRouter,
    })
    expect(screen.getByText('rescan-active')).toBeInTheDocument()
    expect(screen.queryByText('create-wallet-form')).not.toBeInTheDocument()
  })
})

describe('ImportStepImportDetails', () => {
  const importProps = { onSubmit: vi.fn(), onBack: vi.fn() }

  it('passes the block height to the form', () => {
    render(
      <ImportStepImportDetails
        walletSessionInfo={NO_WALLET_SESSION}
        rescanning={false}
        blockHeight={800_000}
        {...importProps}
      />,
    )
    expect(screen.getByText('import-details-form:800000')).toBeInTheDocument()
  })

  it('names the active wallet instead of showing the form', () => {
    render(<ImportStepImportDetails walletSessionInfo={ACTIVE_WALLET_SESSION} rescanning={false} {...importProps} />)
    expect(screen.getByText('other-wallet-active:Satoshi.jmdat')).toBeInTheDocument()
    expect(screen.queryByText(/^import-details-form/)).not.toBeInTheDocument()
  })

  it('reports a running rescan instead of showing the form', () => {
    render(<ImportStepImportDetails walletSessionInfo={NO_WALLET_SESSION} rescanning {...importProps} />)
    expect(screen.getByText('rescan-active')).toBeInTheDocument()
    expect(screen.queryByText(/^import-details-form/)).not.toBeInTheDocument()
  })
})

describe('guard props', () => {
  it('requires the wallet session and rescan state, so that no caller can show the forms unguarded', () => {
    const importProps = { onSubmit: vi.fn(), onBack: vi.fn() }
    // @ts-expect-error walletSessionInfo is required
    const create = <CreateStepWalletDetails {...formProps} />
    // @ts-expect-error walletSessionInfo and rescanning are required
    const walletDetails = <ImportStepWalletDetails {...formProps} />
    // @ts-expect-error walletSessionInfo and rescanning are required
    const importDetails = <ImportStepImportDetails {...importProps} />
    expect([create, walletDetails, importDetails]).toHaveLength(3)
  })
})
