import type { ReactNode } from 'react'
import { act, render, screen, fireEvent, waitFor } from '@testing-library/react'
import { describe, expect, it, vi, beforeEach } from 'vitest'
import type { WalletInfoApiObject } from '@/hooks/useQueryDisplayWallet'
import type { WalletFileName } from '@/lib/utils'
import { SignMessageDialog } from './SignMessageDialog'

type ChildrenProps = { children: ReactNode }
type DialogProps = ChildrenProps & { open?: boolean; onOpenChange?: (open: boolean) => void }

const h = vi.hoisted(() => ({
  walletInfo: undefined as WalletInfoApiObject | undefined,
  queryMount: vi.fn(),
  queryUnmount: vi.fn(),
  mutateAsync: vi.fn(),
  reset: vi.fn(),
  isPending: false,
  isError: false,
  error: null,
  toastSuccess: vi.fn(),
}))

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}))

vi.mock('sonner', () => ({
  toast: {
    success: (message: string) => {
      h.toastSuccess(message)
    },
  },
}))

vi.mock('@/hooks/useApiClient', () => ({
  useApiClient: () => ({}),
}))

vi.mock('@/hooks/useQueryDisplayWallet', async () => {
  const { useEffect } = await import('react')
  return {
    useQueryDisplayWallet: () => {
      useEffect(() => {
        h.queryMount()
        return () => {
          h.queryUnmount()
        }
      }, [])
      return { walletInfo: h.walletInfo }
    },
  }
})

vi.mock('@joinmarket-webui/joinmarket-api-ts/@tanstack/react-query', () => ({
  signmessageMutation: vi.fn(() => ({})),
}))

vi.mock('@tanstack/react-query', () => ({
  useMutation: () => ({
    mutateAsync: h.mutateAsync,
    reset: h.reset,
    isPending: h.isPending,
    isError: h.isError,
    error: h.error,
  }),
}))

vi.mock('@/components/ui/dialog', () => ({
  // Retain closed content to model the interval before Radix finishes its exit animation.
  Dialog: ({ children, open, onOpenChange }: DialogProps) => (
    <div data-testid="dialog" data-state={open ? 'open' : 'closed'}>
      <button onClick={() => onOpenChange?.(false)}>Close Dialog</button>
      {children}
    </div>
  ),
  DialogContent: ({ children }: ChildrenProps) => <div data-testid="dialog-content">{children}</div>,
  DialogHeader: ({ children }: ChildrenProps) => <div>{children}</div>,
  DialogTitle: ({ children }: ChildrenProps) => <div>{children}</div>,
  DialogDescription: ({ children }: ChildrenProps) => <div>{children}</div>,
  DialogFooter: ({ children }: ChildrenProps) => <div>{children}</div>,
}))

vi.mock('@/components/ui/select', () => ({
  Select: ({ children, onValueChange }: { children: ReactNode; onValueChange: (val: string) => void }) => (
    <div data-testid="select">
      <button onClick={() => onValueChange('bc1qtestaddress')}>Select Address</button>
      {children}
    </div>
  ),
  SelectTrigger: ({ children }: ChildrenProps) => <div>{children}</div>,
  SelectValue: ({ placeholder }: { placeholder?: string }) => <div>{placeholder}</div>,
  SelectContent: ({ children }: ChildrenProps) => <div>{children}</div>,
  SelectItem: ({ children }: ChildrenProps) => <div>{children}</div>,
}))

describe('SignMessageDialog', () => {
  const walletFileName = 'wallet.jmdat' as WalletFileName

  beforeEach(() => {
    h.queryMount.mockClear()
    h.queryUnmount.mockClear()
    h.walletInfo = undefined
    h.mutateAsync.mockReset()
    h.reset.mockReset()
    h.isPending = false
    h.isError = false
    h.error = null
    h.toastSuccess.mockReset()
  })

  it('renders dialog header and inputs when open', () => {
    render(<SignMessageDialog open={true} onOpenChange={vi.fn()} walletFileName={walletFileName} />)

    expect(screen.getByText('settings.sign_message_modal.title')).toBeInTheDocument()
    expect(screen.getByText('settings.sign_message_modal.label_address')).toBeInTheDocument()
    expect(screen.getByText('settings.sign_message_modal.label_message')).toBeInTheDocument()
  })

  it('keeps sign button disabled when inputs are empty', () => {
    render(<SignMessageDialog open={true} onOpenChange={vi.fn()} walletFileName={walletFileName} />)

    const signButton = screen.getByText('settings.sign_message_modal.button_sign')
    expect(signButton).toBeDisabled()
  })

  it('enables sign button and submits form when inputs are provided', async () => {
    h.mutateAsync.mockResolvedValueOnce({ signature: 'mock-signature-base64' })

    render(<SignMessageDialog open={true} onOpenChange={vi.fn()} walletFileName={walletFileName} />)

    const addressInput = screen.getByPlaceholderText('settings.sign_message_modal.placeholder_address')
    const messageInput = screen.getByPlaceholderText('settings.sign_message_modal.placeholder_message')

    fireEvent.change(addressInput, { target: { value: "m/84'/0'/0'/0/0" } })
    fireEvent.change(messageInput, { target: { value: 'Hello JoinMarket' } })

    const signButton = screen.getByText('settings.sign_message_modal.button_sign')
    expect(signButton).not.toBeDisabled()

    fireEvent.click(signButton)

    await waitFor(() => {
      expect(h.mutateAsync).toHaveBeenCalledWith({
        path: { walletname: walletFileName },
        body: {
          hd_path: "m/84'/0'/0'/0/0",
          message: 'Hello JoinMarket',
        },
      })
    })

    expect(screen.getByText('settings.sign_message_modal.label_signature')).toBeInTheDocument()
    expect(screen.getAllByDisplayValue('mock-signature-base64').length).toBeGreaterThan(0)
  })

  it('signs the message exactly as entered', async () => {
    h.mutateAsync.mockResolvedValueOnce({ signature: 'mock-signature-base64' })

    render(<SignMessageDialog open={true} onOpenChange={vi.fn()} walletFileName={walletFileName} />)

    fireEvent.change(screen.getByPlaceholderText('settings.sign_message_modal.placeholder_address'), {
      target: { value: " m/84'/0'/0'/0/0 " },
    })
    fireEvent.change(screen.getByPlaceholderText('settings.sign_message_modal.placeholder_message'), {
      target: { value: '  Hello JoinMarket\n' },
    })
    fireEvent.click(screen.getByText('settings.sign_message_modal.button_sign'))

    await waitFor(() => {
      expect(h.mutateAsync).toHaveBeenCalledWith({
        path: { walletname: walletFileName },
        body: {
          hd_path: "m/84'/0'/0'/0/0",
          message: '  Hello JoinMarket\n',
        },
      })
    })
  })

  it('resolves address to hd_path if address is found in walletInfo', async () => {
    h.walletInfo = {
      accounts: [
        {
          branches: [
            {
              entries: [
                {
                  address: 'bc1qtestaddress',
                  hd_path: "m/84'/0'/0'/0/2",
                },
              ],
            },
          ],
        },
      ],
    } as unknown as WalletInfoApiObject

    h.mutateAsync.mockResolvedValueOnce({ signature: 'mock-sig' })

    render(<SignMessageDialog open={true} onOpenChange={vi.fn()} walletFileName={walletFileName} />)

    const addressInput = screen.getByPlaceholderText('settings.sign_message_modal.placeholder_address')
    const messageInput = screen.getByPlaceholderText('settings.sign_message_modal.placeholder_message')

    fireEvent.change(addressInput, { target: { value: 'bc1qtestaddress' } })
    fireEvent.change(messageInput, { target: { value: 'Test' } })

    fireEvent.click(screen.getByText('settings.sign_message_modal.button_sign'))

    await waitFor(() => {
      expect(h.mutateAsync).toHaveBeenCalledWith({
        path: { walletname: walletFileName },
        body: {
          hd_path: "m/84'/0'/0'/0/2",
          message: 'Test',
        },
      })
    })
  })

  it('updates address input when an address is selected from wallet', async () => {
    h.walletInfo = {
      accounts: [
        {
          branches: [
            {
              entries: [
                {
                  address: 'bc1qtestaddress',
                  hd_path: "m/84'/0'/0'/0/2",
                },
              ],
            },
          ],
        },
      ],
    } as unknown as WalletInfoApiObject

    render(<SignMessageDialog open={true} onOpenChange={vi.fn()} walletFileName={walletFileName} />)

    const selectButton = screen.getByText('Select Address')
    fireEvent.click(selectButton)

    const addressInput = screen.getByPlaceholderText('settings.sign_message_modal.placeholder_address')
    await waitFor(() => {
      expect(addressInput).toHaveValue('bc1qtestaddress')
    })
  })

  it('resets inputs and signature when Reset button is clicked', () => {
    render(<SignMessageDialog open={true} onOpenChange={vi.fn()} walletFileName={walletFileName} />)

    const addressInput = screen.getByPlaceholderText('settings.sign_message_modal.placeholder_address')
    fireEvent.change(addressInput, { target: { value: 'test' } })

    const resetButton = screen.getByText('settings.sign_message_modal.button_reset')
    fireEvent.click(resetButton)

    expect(addressInput).toHaveValue('')
    expect(h.reset).toHaveBeenCalled()
  })

  it('calls onOpenChange(false) and resets state when closed', () => {
    const onOpenChange = vi.fn()
    render(<SignMessageDialog open={true} onOpenChange={onOpenChange} walletFileName={walletFileName} />)

    fireEvent.click(screen.getByText('global.close'))
    expect(onOpenChange).toHaveBeenCalledWith(false)
    expect(h.reset).toHaveBeenCalled()
  })

  it.each(['button', 'dismiss', 'external'] as const)(
    'discards a pending signature after %s close and reopen',
    async (closeMethod) => {
      let resolveSignature!: (value: { signature: string }) => void
      const pendingSignature = new Promise<{ signature: string }>((resolve) => {
        resolveSignature = resolve
      })
      h.mutateAsync.mockReturnValueOnce(pendingSignature)
      const onOpenChange = vi.fn()
      const { rerender } = render(
        <SignMessageDialog open={true} onOpenChange={onOpenChange} walletFileName={walletFileName} />,
      )
      fireEvent.change(screen.getByPlaceholderText('settings.sign_message_modal.placeholder_address'), {
        target: { value: "m/84'/0'/0'/0/0" },
      })
      fireEvent.change(screen.getByPlaceholderText('settings.sign_message_modal.placeholder_message'), {
        target: { value: 'Old message' },
      })
      fireEvent.click(screen.getByText('settings.sign_message_modal.button_sign'))
      await waitFor(() => expect(h.mutateAsync).toHaveBeenCalledOnce())

      if (closeMethod !== 'external') {
        fireEvent.click(screen.getByText(closeMethod === 'button' ? 'global.close' : 'Close Dialog'))
        expect(onOpenChange).toHaveBeenCalledWith(false)
      }
      rerender(<SignMessageDialog open={false} onOpenChange={onOpenChange} walletFileName={walletFileName} />)
      rerender(<SignMessageDialog open={true} onOpenChange={onOpenChange} walletFileName={walletFileName} />)
      await act(async () => {
        resolveSignature({ signature: 'obsolete-signature' })
        await pendingSignature
      })

      expect(screen.queryByText('settings.sign_message_modal.label_signature')).not.toBeInTheDocument()
      expect(screen.getByPlaceholderText('settings.sign_message_modal.placeholder_message')).toHaveValue('')
      expect(screen.getByText('settings.sign_message_modal.button_sign')).toBeDisabled()
    },
  )

  it('keeps the new signature when an operation from the previous opening completes later', async () => {
    let resolveOldSignature!: (value: { signature: string }) => void
    const pendingSignature = new Promise<{ signature: string }>((resolve) => {
      resolveOldSignature = resolve
    })
    h.mutateAsync.mockReturnValueOnce(pendingSignature).mockResolvedValueOnce({ signature: 'current-signature' })
    const onOpenChange = vi.fn()
    const { rerender } = render(
      <SignMessageDialog open={true} onOpenChange={onOpenChange} walletFileName={walletFileName} />,
    )
    const submitMessage = (message: string) => {
      fireEvent.change(screen.getByPlaceholderText('settings.sign_message_modal.placeholder_address'), {
        target: { value: "m/84'/0'/0'/0/0" },
      })
      fireEvent.change(screen.getByPlaceholderText('settings.sign_message_modal.placeholder_message'), {
        target: { value: message },
      })
      fireEvent.click(screen.getByText('settings.sign_message_modal.button_sign'))
    }
    submitMessage('Old message')
    await waitFor(() => expect(h.mutateAsync).toHaveBeenCalledOnce())
    fireEvent.click(screen.getByText('global.close'))
    rerender(<SignMessageDialog open={false} onOpenChange={onOpenChange} walletFileName={walletFileName} />)
    rerender(<SignMessageDialog open={true} onOpenChange={onOpenChange} walletFileName={walletFileName} />)
    submitMessage('Current message')
    await waitFor(() => expect(screen.getAllByDisplayValue('current-signature')).not.toHaveLength(0))
    await act(async () => {
      resolveOldSignature({ signature: 'obsolete-signature' })
      await pendingSignature
    })

    expect(screen.getAllByDisplayValue('current-signature')).not.toHaveLength(0)
    expect(screen.queryByDisplayValue('obsolete-signature')).not.toBeInTheDocument()
    expect(screen.getByPlaceholderText('settings.sign_message_modal.placeholder_message')).toHaveValue(
      'Current message',
    )
  })

  it('retains the dialog shell and discards results during closing and rapid reopening', async () => {
    let resolveSignature!: (value: { signature: string }) => void
    const pendingSignature = new Promise<{ signature: string }>((resolve) => {
      resolveSignature = resolve
    })
    h.mutateAsync.mockReturnValueOnce(pendingSignature)
    const onOpenChange = vi.fn()
    const { rerender } = render(
      <SignMessageDialog open={true} onOpenChange={onOpenChange} walletFileName={walletFileName} />,
    )
    const shell = screen.getByTestId('dialog-content')
    fireEvent.change(screen.getByPlaceholderText('settings.sign_message_modal.placeholder_address'), {
      target: { value: "m/84'/0'/0'/0/0" },
    })
    fireEvent.change(screen.getByPlaceholderText('settings.sign_message_modal.placeholder_message'), {
      target: { value: 'Old message' },
    })
    fireEvent.click(screen.getByText('settings.sign_message_modal.button_sign'))
    await waitFor(() => expect(h.mutateAsync).toHaveBeenCalledOnce())

    rerender(<SignMessageDialog open={false} onOpenChange={onOpenChange} walletFileName={walletFileName} />)
    expect(screen.getByTestId('dialog-content')).toBe(shell)
    expect(screen.getByTestId('dialog')).toHaveAttribute('data-state', 'closed')
    await act(async () => {
      resolveSignature({ signature: 'obsolete-signature' })
      await pendingSignature
    })
    expect(screen.queryByDisplayValue('obsolete-signature')).not.toBeInTheDocument()

    rerender(<SignMessageDialog open={true} onOpenChange={onOpenChange} walletFileName={walletFileName} />)
    expect(screen.getByTestId('dialog-content')).toBe(shell)
    expect(screen.getByPlaceholderText('settings.sign_message_modal.placeholder_message')).toHaveValue('')
    expect(screen.queryByDisplayValue('obsolete-signature')).not.toBeInTheDocument()
  })

  it('keeps the wallet query mounted across dialog open and close transitions', () => {
    const onOpenChange = vi.fn()
    const { rerender } = render(
      <SignMessageDialog open={false} onOpenChange={onOpenChange} walletFileName={walletFileName} />,
    )
    expect(h.queryMount).toHaveBeenCalledOnce()
    rerender(<SignMessageDialog open={true} onOpenChange={onOpenChange} walletFileName={walletFileName} />)
    rerender(<SignMessageDialog open={false} onOpenChange={onOpenChange} walletFileName={walletFileName} />)
    rerender(<SignMessageDialog open={true} onOpenChange={onOpenChange} walletFileName={walletFileName} />)
    expect(h.queryMount).toHaveBeenCalledOnce()
    expect(h.queryUnmount).not.toHaveBeenCalled()
  })
})
