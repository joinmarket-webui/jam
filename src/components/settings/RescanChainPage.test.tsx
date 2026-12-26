import type { ComponentProps } from 'react'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi, beforeEach } from 'vitest'
import { routes } from '@/constants/routes'
import { type RescanInfo } from '@/context/JamSessionInfoContext'
import { SEGWIT_ACTIVATION_BLOCK, type WalletFileName } from '@/lib/utils'
import { withRuntimeLocale } from '@/test/withRuntimeLocale'
import type { BlockHeight } from '@/types/global'
import { RescanChainPage } from './RescanChainPage'

type MutationConfig = {
  mutationFn: (blockHeight: number) => Promise<unknown>
  onSuccess: () => void
  onError: (error: unknown) => void
}

const mutateAsync = vi.fn<(blockHeight: BlockHeight) => Promise<unknown>>().mockResolvedValue(undefined)
const rescanblockchainMock = vi.fn<() => Promise<{ data: unknown }>>().mockResolvedValue({ data: 'ok' })
const navigateMock = vi.fn()
const setRescanInfo = vi.fn()
const toastSuccess = vi.fn()
const toastError = vi.fn()
let mutationConfig: MutationConfig
let rescanInfo: RescanInfo
const currentBlockHeight: BlockHeight = SEGWIT_ACTIVATION_BLOCK
const blockHeightMock = vi.hoisted(() => ({ current: undefined as BlockHeight | undefined }))

vi.mock('@tanstack/react-query', () => ({
  useMutation: (config: MutationConfig) => {
    mutationConfig = config
    return { mutateAsync, isPending: false }
  },
}))

vi.mock('@joinmarket-webui/joinmarket-api-ts/jm', () => ({
  rescanblockchain: () => rescanblockchainMock(),
}))

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, options?: Record<string, unknown>) => key + (options ? ' ' + JSON.stringify(options) : ''),
  }),
}))

vi.mock('react-router-dom', () => ({
  useNavigate: () => navigateMock,
}))

vi.mock('sonner', () => ({
  toast: {
    success: (m: string) => {
      toastSuccess(m)
    },
    error: (m: string) => {
      toastError(m)
    },
  },
}))

vi.mock('@/context/JamSessionInfoContext', () => ({
  useRescanStatus: () => ({ rescanInfo, setRescanInfo }),
  useCurrentBlockHeight: () => ({ currentBlockHeight: blockHeightMock.current }),
}))

vi.mock('@/hooks/useApiClient', () => ({
  useApiClient: () => ({}),
}))

vi.mock('@/lib/errorReason', () => ({
  getErrorReason: () => 'reason',
}))

const walletFileName = 'wallet.jmdat' as WalletFileName

// react-hook-form runs validation after mount; flushing inside async act keeps
// that deferred state update from triggering a "not wrapped in act" warning.
const renderPage = async (props: Omit<ComponentProps<typeof RescanChainPage>, 'walletFileName'> = {}) => {
  await act(async () => {
    render(<RescanChainPage walletFileName={walletFileName} {...props} />)
    await Promise.resolve()
  })
}

// renders before the block height is known, as after a page reload
const renderWithoutBlockHeight = async () => {
  blockHeightMock.current = undefined
  let view: ReturnType<typeof render> | undefined
  await act(async () => {
    view = render(<RescanChainPage walletFileName={walletFileName} />)
    await Promise.resolve()
  })
  const rerenderWithBlockHeight = async (blockHeight: BlockHeight) => {
    blockHeightMock.current = blockHeight
    await act(async () => {
      view!.rerender(<RescanChainPage walletFileName={walletFileName} />)
      await Promise.resolve()
    })
  }
  return {
    input: screen.getByRole('spinbutton', { name: 'rescan_chain.label_blockheight' }),
    rerenderWithBlockHeight,
  }
}

describe('RescanChainPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    rescanInfo = { updatedAt: 0, rescanning: false, progress: undefined, progressInPercentage: undefined }
    blockHeightMock.current = currentBlockHeight
  })

  it('renders the form', async () => {
    await withRuntimeLocale('en-US', async () => {
      await renderPage()

      expect(screen.getByText('rescan_chain.title')).toBeInTheDocument()

      expect(screen.getByRole('spinbutton', { name: 'rescan_chain.label_blockheight' })).toBeInTheDocument()
      expect(screen.getByPlaceholderText('rescan_chain.placeholder_blockheight')).toBeInTheDocument()

      expect(screen.getByRole('button', { name: /rescan_chain\.preset_blocks_day/ })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: /rescan_chain\.preset_blocks_year/ })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: /rescan_chain\.preset_from_block/ })).toBeInTheDocument()

      expect(screen.getByRole('button', { name: 'rescan_chain.text_button_submit' })).toBeInTheDocument()
    })
  })

  it('renders the form and navigates back', async () => {
    await renderPage({ backLinkTarget: 'home' })

    expect(screen.getByText('global.back')).toBeInTheDocument()
    fireEvent.click(screen.getByTitle('global.back'))

    expect(navigateMock).toHaveBeenCalledWith(routes.home)
  })

  it('does not render the back button when backLinkTarget is not provided', async () => {
    await renderPage()

    expect(screen.queryByTitle('global.back')).not.toBeInTheDocument()
  })

  it('shows the in-progress alert without progress', async () => {
    rescanInfo = { updatedAt: 0, rescanning: true, progress: undefined }
    await renderPage()
    expect(screen.getByText('app.alert_rescan_in_progress')).toBeInTheDocument()
  })

  it('shows the in-progress alert with progress', async () => {
    rescanInfo = { updatedAt: 0, rescanning: true, progress: 0.4221, progressInPercentage: '42.2' }
    await renderPage()
    expect(screen.getByText(/app.alert_rescan_in_progress_with_progress/)).toBeInTheDocument()
  })

  it('shows why the last rescan failed', async () => {
    rescanInfo = { updatedAt: 1, rescanning: false, error: 'pruned data' }
    await renderPage()
    expect(screen.getByRole('alert')).toHaveTextContent('rescan_chain.error_rescan_failed {"reason":"pruned data"}')
    expect(screen.getByRole('button', { name: 'rescan_chain.text_button_submit' })).toBeEnabled()
  })

  it('does not show an error if the last rescan did not fail', async () => {
    await renderPage()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('submits a valid block height through the mutation', async () => {
    await renderPage()
    const input = screen.getByPlaceholderText('rescan_chain.placeholder_blockheight')
    fireEvent.change(input, { target: { value: String(currentBlockHeight - 1) } })
    fireEvent.submit(input.closest('form')!)

    await waitFor(() => expect(mutateAsync).toHaveBeenCalledWith(currentBlockHeight - 1))
  })

  it('submits an invalid block height and verifies form error', async () => {
    await renderPage()
    const input = screen.getByPlaceholderText('rescan_chain.placeholder_blockheight')
    fireEvent.change(input, { target: { value: String(currentBlockHeight + 1) } })
    fireEvent.submit(input.closest('form')!)

    await waitFor(() => expect(screen.getByText(/rescan_chain\.feedback_invalid_blockheight/)).toBeInTheDocument())
    expect(mutateAsync).not.toHaveBeenCalled()
  })

  it('mutationFn calls the rescan API and returns data', async () => {
    await renderPage()
    await expect(mutationConfig.mutationFn(currentBlockHeight - 1)).resolves.toBe('ok')
    expect(rescanblockchainMock).toHaveBeenCalled()
  })

  it('onSuccess shows a toast and updates rescan info', async () => {
    await renderPage()
    mutationConfig.onSuccess()
    expect(toastSuccess).toHaveBeenCalled()
    expect(setRescanInfo).toHaveBeenCalledWith(expect.objectContaining({ rescanning: true }))
  })

  it('onError shows an error toast and resets rescan info', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    await renderPage()
    mutationConfig.onError(new Error('boom'))
    expect(toastError).toHaveBeenCalled()
    expect(setRescanInfo).toHaveBeenCalledWith(expect.objectContaining({ rescanning: false }))
    consoleSpy.mockRestore()
  })

  describe('when the block height is only known after rendering (e.g. after a page reload)', () => {
    it('defaults to the last day of blocks once the block height is known', async () => {
      const { input, rerenderWithBlockHeight } = await renderWithoutBlockHeight()
      expect(input).toHaveValue(SEGWIT_ACTIVATION_BLOCK)

      await rerenderWithBlockHeight(925_000)
      expect(input).toHaveValue(924_856)

      // later blocks do not change the default again
      await rerenderWithBlockHeight(925_001)
      expect(input).toHaveValue(924_856)
    })

    it('keeps a value entered before the block height is known', async () => {
      const { input, rerenderWithBlockHeight } = await renderWithoutBlockHeight()
      fireEvent.change(input, { target: { value: '800000' } })

      await rerenderWithBlockHeight(925_000)
      expect(input).toHaveValue(800_000)
    })
  })
})
