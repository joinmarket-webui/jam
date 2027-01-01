import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Jar } from '@/context/JamWalletInfoContext'
import type { Utxo } from '@/hooks/useQueryUtxos'
import { normalizeAppError } from '@/lib/errorReason'
import type { JamFeeConfigValues } from '@/lib/feeConfig'
import { TX_FEE_UNITS } from '@/lib/feeConfig'
import { toTakerStatusInfo } from '@/lib/takerStatus'
import { jmTxStore } from '@/store/jmTxStore'
import { flushActUpdates } from '@/test/flushActUpdates'
import { SendPage } from './SendPage'
import type { SendFormValues } from './types'

const mocks = vi.hoisted(() => ({
  clearCurrentPaymentAttempt: vi.fn(),
  currentPaymentAttemptPresent: false,
  directSend: vi.fn(),
  fetchIfMissing: vi.fn(),
  feeConfigMissing: false,
  feeConfigLoading: false,
  feeConfigPending: false,
  refetchFeeConfig: vi.fn(),
  refetchWalletInfo: vi.fn(),
  feeConfigLoadError: null as string | null,
  getFeeConfigValues: vi.fn<() => JamFeeConfigValues>(),
  sessionLoaded: true,
  onOpenUtxoSelector: vi.fn(),
  scrollIntoView: vi.fn(),
  setCurrentPaymentAttempt: vi.fn(),
  setWaitForUtxosToBeSpent: vi.fn(),
  startCoinjoin: vi.fn(),
  startCoinjoinIsSuccess: false,
  stopCoinjoinRefetch: vi.fn(),
  takerRunning: false,
  takerStatus: undefined as string | undefined,
  takerTxid: undefined as string | undefined,
  schedulerRunning: false,
  makerRunning: false,
  toastError: vi.fn(),
  toastInfo: vi.fn(),
  toastSuccess: vi.fn(),
  toastWarning: vi.fn(),
  utxoSelectorDisabled: false,
  walletInfoIsFetching: false,
  currentPaymentAttemptIsSweep: false,
  currentPaymentAttemptEnded: false,
  walletInfoIsLoading: false,
  waitForUtxosToBeSpent: [] as string[],
  hasOrders: true,
  orderbookIsLoading: false,
  orderbookError: null as Error | null,
}))

vi.mock('@joinmarket-webui/joinmarket-api-ts/@tanstack/react-query', () => ({
  directsendMutation: vi.fn(() => ({ mutationFn: mocks.directSend })),
  docoinjoinMutation: vi.fn(() => ({ mutationFn: mocks.startCoinjoin })),
  stopcoinjoinOptions: vi.fn(() => ({ queryKey: ['stopcoinjoin'], queryFn: vi.fn() })),
}))

type MutationOptions = {
  mutationFn: (input?: unknown) => Promise<unknown>
  onError?: (error: unknown) => void
  onMutate?: () => void
  onSuccess?: (result: unknown, input?: unknown) => void
}

vi.mock('@tanstack/react-query', () => ({
  useMutation: vi.fn((options: MutationOptions) => ({
    error: undefined,
    isPending: false,
    isSuccess: options.mutationFn === mocks.startCoinjoin ? mocks.startCoinjoinIsSuccess : false,
    mutateAsync: async (input?: unknown) => {
      options.onMutate?.()
      try {
        const result = await options.mutationFn(input)
        options.onSuccess?.(result, input)
        return result
      } catch (error) {
        options.onError?.(error)
        throw error
      }
    },
    reset: vi.fn(),
  })),
  useQuery: vi.fn(() => ({
    refetch: mocks.stopCoinjoinRefetch,
  })),
}))

vi.mock('react-i18next', () => ({
  Trans: ({ i18nKey, values }: { i18nKey: string; values?: unknown }) =>
    values ? `${i18nKey}:${JSON.stringify(values)}` : i18nKey,
  useTranslation: () => ({
    t: (key: string, options?: Record<string, unknown>) => (options ? `${key}:${JSON.stringify(options)}` : key),
  }),
}))

vi.mock('@/hooks/useQueryOrderbook', () => ({
  useQueryOrderbook: () => ({
    hasOrders: mocks.hasOrders,
    queryResult: {
      isLoading: mocks.orderbookIsLoading,
      error: mocks.orderbookError,
    },
  }),
}))

vi.mock('sonner', () => ({
  toast: {
    error: mocks.toastError,
    info: mocks.toastInfo,
    success: mocks.toastSuccess,
    warning: mocks.toastWarning,
  },
}))

vi.mock('@/components/settings/fees/FeeConfigDialog', () => ({
  FeeConfigDialog: ({ open }: { open: boolean }) => <div>fee-config-dialog:{JSON.stringify({ open })}</div>,
}))

vi.mock('@/components/ui/jam/FeeConfigErrorAlert', () => ({
  FeeConfigErrorAlert: ({
    onOpenFeeConfig,
    onRetry,
    loadError,
  }: {
    onOpenFeeConfig: () => void
    onRetry?: () => void
    loadError?: string | null
  }) => (
    <>
      <button onClick={onOpenFeeConfig}>open-fee-config{loadError ? `:${loadError}` : ''}</button>
      {onRetry && <button onClick={onRetry}>retry-fee-config</button>}
    </>
  ),
}))

vi.mock('@/components/ui/jam/PageLoading', () => ({
  PageLoading: () => <div>page-loading</div>,
}))

vi.mock('@/hooks/useApiClient', () => ({
  useApiClient: () => ({}),
}))

vi.mock('@/hooks/useFeeConfigValidation', () => ({
  useFeeConfigValidation: () => ({
    feeConfigValues: mocks.getFeeConfigValues(),
    // getter so a captured reference reflects later toggles of mocks.feeConfigMissing
    get maxFeesConfigMissing() {
      return mocks.feeConfigMissing
    },
    isLoading: mocks.feeConfigLoading,
    isPending: mocks.feeConfigPending,
    loadError: mocks.feeConfigLoadError,
    refetchAll: mocks.refetchFeeConfig,
  }),
}))

vi.mock('@/hooks/useJmConfig', () => ({
  useJmConfig: () => ({
    fetchIfMissing: mocks.fetchIfMissing,
  }),
}))

vi.mock('@/hooks/useRefreshSession', () => ({
  useRefreshSession: vi.fn(),
}))

vi.mock('@/hooks/useUtxoSelectionDialog', () => ({
  useUtxoSelectionDialog: () => ({
    dialogProps: { open: false },
    isSubmitting: false,
    onOpenUtxoSelector: mocks.onOpenUtxoSelector,
    utxoSelectorDisabled: mocks.utxoSelectorDisabled,
  }),
}))

vi.mock('@/lib/queryClient', () => ({
  withMutationDelay: (mutationFn: unknown) => mutationFn,
}))

vi.mock('@/lib/utils', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/utils')>()),
  scrollIntoView: mocks.scrollIntoView,
}))

vi.mock('@/store/jamSettingsStore', () => ({
  useDeveloperMode: () => ({ enabled: true }),
}))

vi.mock('@/context/JamDisplayContext', () => ({
  useJamDisplayContext: () => ({ addressChunkingEnabled: false }),
}))

vi.mock('@/context/JamSessionInfoContext', () => ({
  useJamSessionInfoContext: () => ({
    walletSessionInfo: { loaded: mocks.sessionLoaded, active: mocks.sessionLoaded },
    clearCurrentPaymentAttempt: mocks.clearCurrentPaymentAttempt,
    rescanInfo: { rescanning: false },
    setCurrentPaymentAttempt: mocks.setCurrentPaymentAttempt,
    takerInfo: {
      currentPaymentAttempt: mocks.currentPaymentAttemptPresent
        ? {
            ...(mocks.currentPaymentAttemptIsSweep ? collaborativeSweepValues : collaborativeValues),
            outcome: mocks.currentPaymentAttemptEnded ? { running: false, status: mocks.takerStatus } : undefined,
          }
        : undefined,
      status: toTakerStatusInfo(
        mocks.takerStatus === undefined ? undefined : { running: false, status: mocks.takerStatus },
      ),
      __raw:
        mocks.takerStatus === undefined
          ? undefined
          : { running: false, status: mocks.takerStatus, txid: mocks.takerTxid },
      running: mocks.takerRunning,
    },
    schedulerInfo: {
      running: mocks.schedulerRunning,
    },
    makerInfo: {
      running: mocks.makerRunning,
    },
  }),
}))

vi.mock('@/context/JamWalletInfoContext', () => ({
  useAddressSummary: () => ({ addressSummary: {} }),
  useJamWalletInfoContext: () => ({
    isFetching: mocks.walletInfoIsFetching,
    isLoading: mocks.walletInfoIsLoading,
    refetch: mocks.refetchWalletInfo,
    setWaitForUtxosToBeSpent: mocks.setWaitForUtxosToBeSpent,
    utxosHashHex: 'hash-before',
    waitForUtxosToBeSpent: mocks.waitForUtxosToBeSpent,
  }),
  useJars: () => ({ jars }),
  useWalletBalanceSummary: () => ({ walletBalanceSummary: balanceSummary }),
}))

vi.mock('./PaymentAbortDialog', () => ({
  PaymentAbortDialog: ({ open, onConfirm }: { open: boolean; onConfirm: () => Promise<void> }) => (
    <div>
      abort-dialog:{JSON.stringify({ open })}
      {open ? <button onClick={() => void onConfirm()}>confirm-abort</button> : null}
    </div>
  ),
}))

vi.mock('./PaymentConfirmDialog', () => ({
  default: ({
    open,
    onConfirm,
    values,
  }: {
    open: boolean
    onConfirm: (values: SendFormValues) => Promise<void>
    values: SendFormValues
  }) => (
    <div>
      payment-confirm:{String(open)}
      {open ? <button onClick={() => void onConfirm(values).catch(() => {})}>confirm-payment</button> : null}
    </div>
  ),
}))

vi.mock('./SendForm', () => ({
  SendForm: ({
    disabled,
    initialValues,
    onSourceJarChange,
    onSubmit,
    sourceJarLabelButton,
  }: {
    disabled?: boolean
    initialValues?: Partial<SendFormValues>
    onSourceJarChange?: (jarIndex: number | undefined) => void
    onSubmit: (values: SendFormValues) => void
    sourceJarLabelButton?: () => React.ReactElement
  }) => (
    <div>
      send-form:{JSON.stringify({ disabled })}
      <div>send-form-initial-address:{initialValues?.destination?.address ?? 'none'}</div>
      <div>send-form-initial-amount:{JSON.stringify(initialValues?.amount) ?? 'none'}</div>
      <div>{sourceJarLabelButton?.()}</div>
      <input aria-label="send-form-input" />
      <button
        onClick={() => {
          onSourceJarChange?.(0)
          onSubmit(directValues)
        }}
      >
        submit-direct
      </button>
      <button
        onClick={() => {
          onSourceJarChange?.(0)
          onSubmit(collaborativeValues.data)
        }}
      >
        submit-coinjoin
      </button>
    </div>
  ),
}))

vi.mock('./UtxoSelectionDialog', () => ({
  UtxoSelectionDialog: () => <div>utxo-selection-dialog</div>,
}))

const balanceSummary = {
  calculatedAvailableBalanceInSats: 20_000,
  calculatedConfirmedAvailableBalanceInSats: 20_000,
  calculatedAvailableFrozenBalanceInSats: 0,
  calculatedFrozenOrLockedBalanceInSats: 0,
  calculatedTotalBalanceInSats: 20_000,
}

const utxo = {
  address: 'bc1qsource',
  confirmations: 3,
  frozen: false,
  label: '',
  locktime: undefined,
  tries_remaining: 3,
  utxo: 'source-tx:0',
  value: 20_000,
} as unknown as Utxo

const jars: Jar[] = [
  {
    balanceSummary,
    color: '#e2b86a',
    jarIndex: 0,
    name: 'Zero',
    utxos: [utxo],
  },
  {
    balanceSummary,
    color: '#3b5ba9',
    jarIndex: 1,
    name: 'One',
    utxos: [],
  },
]

const directValues: SendFormValues = {
  amount: { amount: 1_000, isSweep: false, sweepAmount: undefined, sweepUtxos: undefined },
  destination: { address: 'bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq', fromJar: undefined },
  isCoinJoin: false,
  source: { fromJar: 0 },
  txFee: { txFeeInBlocks: 3, txFeeInSatsPerVbyte: undefined, txFeeUnit: TX_FEE_UNITS.BLOCKS },
}

const collaborativeValues = {
  createdAt: 1,
  data: {
    ...directValues,
    isCoinJoin: true,
    numCollaborators: 4,
  },
  utxosHashHex: 'hash-before',
  walletFileName: 'wallet.jmdat',
}

const collaborativeSweepValues = {
  ...collaborativeValues,
  data: {
    ...collaborativeValues.data,
    amount: { amount: undefined, isSweep: true, sweepAmount: 1_000, sweepUtxos: ['aaaa'.repeat(16) + ':0'] },
  },
}

describe('SendPage', () => {
  beforeEach(() => {
    mocks.clearCurrentPaymentAttempt.mockReset()
    mocks.currentPaymentAttemptPresent = false
    mocks.currentPaymentAttemptIsSweep = false
    mocks.currentPaymentAttemptEnded = false
    mocks.takerStatus = undefined
    mocks.takerTxid = undefined
    mocks.directSend.mockReset()
    mocks.fetchIfMissing.mockReset()
    mocks.fetchIfMissing.mockResolvedValue({ value: '4' })
    mocks.feeConfigMissing = false
    mocks.feeConfigLoading = false
    mocks.feeConfigPending = false
    mocks.refetchFeeConfig.mockReset()
    mocks.refetchWalletInfo.mockReset()
    mocks.refetchWalletInfo.mockResolvedValue({})
    mocks.refetchFeeConfig.mockResolvedValue([])
    mocks.feeConfigLoadError = null
    mocks.getFeeConfigValues.mockReset()
    mocks.getFeeConfigValues.mockReturnValue({
      maxCjAbsoluteFee: 10_000,
      maxCjRelativeFee: 0.01,
      txFee: directValues.txFee,
    })
    mocks.onOpenUtxoSelector.mockReset()
    mocks.scrollIntoView.mockReset()
    mocks.setCurrentPaymentAttempt.mockReset()
    mocks.setWaitForUtxosToBeSpent.mockReset()
    mocks.startCoinjoin.mockReset()
    mocks.startCoinjoinIsSuccess = false
    mocks.stopCoinjoinRefetch.mockReset()
    mocks.stopCoinjoinRefetch.mockResolvedValue({ data: {} })
    mocks.takerRunning = false
    mocks.schedulerRunning = false
    mocks.makerRunning = false
    mocks.toastError.mockReset()
    mocks.toastInfo.mockReset()
    mocks.toastSuccess.mockReset()
    mocks.toastWarning.mockReset()
    mocks.utxoSelectorDisabled = false
    mocks.walletInfoIsFetching = false
    mocks.walletInfoIsLoading = false
    mocks.waitForUtxosToBeSpent = []
    mocks.hasOrders = true
    mocks.orderbookIsLoading = false
    mocks.orderbookError = null
    mocks.sessionLoaded = true
    jmTxStore.setState({ state: {} })
  })

  it('shows loading until session and wallet data are ready', async () => {
    mocks.sessionLoaded = false

    render(<SendPage walletFileName="wallet.jmdat" />)
    await flushActUpdates()

    expect(screen.getByText('page-loading')).toBeInTheDocument()
  })

  it('confirms a direct send and stores the transaction result', async () => {
    const user = userEvent.setup()
    mocks.directSend.mockResolvedValue({
      txinfo: {
        inputs: [{ outpoint: 'source-tx:0' }],
        outputs: [{ address: directValues.destination.address, value_sats: 1_000 }],
        txid: 'txid-success',
      },
    })

    render(<SendPage walletFileName="wallet.jmdat" />)

    await user.click(screen.getByText('submit-direct'))
    await user.click(screen.getByText('confirm-payment'))

    await waitFor(() => expect(mocks.directSend).toHaveBeenCalled())
    expect(jmTxStore.getState().get('txid-success')).toBeDefined()
    expect(mocks.setWaitForUtxosToBeSpent).toHaveBeenCalledWith(['source-tx:0'])
    expect(mocks.toastSuccess).toHaveBeenCalledWith('send.alert_direct_payment_success_title')
    expect(screen.getByText(/send.alert_payment_successful/u)).toBeInTheDocument()
    expect(mocks.scrollIntoView).toHaveBeenCalled()
  })

  it('shows no fee config alert while the fee config values are loading', () => {
    mocks.feeConfigMissing = true
    mocks.feeConfigLoading = true

    render(<SendPage walletFileName="wallet.jmdat" />)

    expect(screen.queryByText(/^open-fee-config/)).not.toBeInTheDocument()
  })

  it('reports a failed load of the fee config values in the fee config alert', () => {
    mocks.feeConfigMissing = true
    mocks.feeConfigLoadError = 'load-failed'

    render(<SendPage walletFileName="wallet.jmdat" />)

    expect(screen.getByText('open-fee-config:load-failed')).toBeInTheDocument()
  })

  it('shows the loading page until the fee config values have been loaded, so the form starts with them', () => {
    mocks.feeConfigPending = true
    mocks.feeConfigLoading = true

    render(<SendPage walletFileName="wallet.jmdat" />)

    expect(screen.getByText('page-loading')).toBeInTheDocument()
    expect(screen.queryByText('submit-coinjoin')).not.toBeInTheDocument()
  })

  it('reports a failed load of the fee config values although the max fees are set', () => {
    mocks.feeConfigLoadError = 'load-failed'

    render(<SendPage walletFileName="wallet.jmdat" />)

    expect(screen.getByText('open-fee-config:load-failed')).toBeInTheDocument()
  })

  it('retries a failed load of the fee config values from the fee config alert', async () => {
    const user = userEvent.setup()
    mocks.feeConfigMissing = true
    mocks.feeConfigLoadError = 'load-failed'

    render(<SendPage walletFileName="wallet.jmdat" />)
    await user.click(screen.getByText('retry-fee-config'))

    expect(mocks.refetchFeeConfig).toHaveBeenCalledOnce()
  })

  it('reports a failed load instead of missing max fees when a CoinJoin is submitted', async () => {
    const user = userEvent.setup()
    mocks.feeConfigMissing = true
    mocks.feeConfigLoadError = 'load-failed'

    render(<SendPage walletFileName="wallet.jmdat" />)
    await user.click(screen.getByText('submit-coinjoin'))

    expect(mocks.startCoinjoin).not.toHaveBeenCalled()
    expect(mocks.toastError).toHaveBeenCalledWith(
      expect.stringMatching(/^settings\.fees\.error_loading_fee_config_failed:/),
    )
    expect(mocks.toastError).not.toHaveBeenCalledWith('send.taker_error_message_max_fees_config_missing')
    // the fee config cannot be edited without its current values
    expect(screen.getByText('fee-config-dialog:{"open":false}')).toBeInTheDocument()
  })

  it('opens fee config instead of starting CoinJoin when max fees are missing', async () => {
    const user = userEvent.setup()
    mocks.feeConfigMissing = true

    render(<SendPage walletFileName="wallet.jmdat" />)

    expect(screen.getByText('fee-config-dialog:{"open":false}')).toBeInTheDocument()

    await user.click(screen.getByText('submit-coinjoin'))

    expect(mocks.startCoinjoin).not.toHaveBeenCalled()
    expect(mocks.toastError).toHaveBeenCalledWith('send.taker_error_message_max_fees_config_missing')
    expect(screen.getByText('fee-config-dialog:{"open":true}')).toBeInTheDocument()
  })

  it('shows the running CoinJoin state and confirms abort', async () => {
    const user = userEvent.setup()
    mocks.takerRunning = true
    mocks.currentPaymentAttemptPresent = true
    mocks.schedulerRunning = false

    render(<SendPage walletFileName="wallet.jmdat" />)

    expect(screen.getByText('send.taker_status.title')).toBeInTheDocument()
    expect(screen.getByText('send-form:{"disabled":true}')).toBeInTheDocument()
    expect(screen.getByText('abort-dialog:{"open":false}')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'global.abort' }))
    expect(screen.getByText('abort-dialog:{"open":true}')).toBeInTheDocument()

    await user.click(screen.getByText('confirm-abort'))
    expect(mocks.stopCoinjoinRefetch).toHaveBeenCalledWith({ throwOnError: true })
  })

  it('shows an error when aborting the CoinJoin fails', async () => {
    const user = userEvent.setup()
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    mocks.takerRunning = true
    mocks.stopCoinjoinRefetch.mockRejectedValue({ message: 'stop boom' })

    render(<SendPage walletFileName="wallet.jmdat" />)

    await user.click(screen.getByRole('button', { name: 'global.abort' }))
    await user.click(screen.getByText('confirm-abort'))

    const message = 'send.error_stopping_collaborative_transaction:{"reason":"stop boom"}'
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith(message))
    expect(screen.getByText(message)).toBeInTheDocument()
    expect(screen.getByText('abort-dialog:{"open":false}')).toBeInTheDocument()
    consoleError.mockRestore()
  })

  it('shows the running CoinJoin state with abort button not present', async () => {
    mocks.takerRunning = true
    mocks.schedulerRunning = true

    render(<SendPage walletFileName="wallet.jmdat" />)
    await flushActUpdates()

    expect(screen.getByText('send.text_coinjoin_already_running')).toBeInTheDocument()
    expect(screen.getByText('send-form:{"disabled":true}')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'global.abort' })).not.toBeInTheDocument()
  })

  it('confirms and starts a collaborative transaction', async () => {
    const user = userEvent.setup()
    mocks.startCoinjoin.mockResolvedValue({})

    render(<SendPage walletFileName="wallet.jmdat" />)

    await user.click(screen.getByText('submit-coinjoin'))
    await user.click(screen.getByText('confirm-payment'))

    await waitFor(() => expect(mocks.startCoinjoin).toHaveBeenCalled())
    expect(mocks.setCurrentPaymentAttempt).toHaveBeenCalled()
    expect(mocks.scrollIntoView).toHaveBeenCalled()
  })

  it('rejects confirmed CoinJoin when max fees config goes missing after submit', async () => {
    const user = userEvent.setup()

    render(<SendPage walletFileName="wallet.jmdat" />)

    await user.click(screen.getByText('submit-coinjoin'))
    mocks.feeConfigMissing = true
    await user.click(screen.getByText('confirm-payment'))

    expect(mocks.startCoinjoin).not.toHaveBeenCalled()
    expect(mocks.toastError).toHaveBeenCalledWith('send.taker_error_message_max_fees_config_missing')
  })

  it('handles errors thrown by the collaborative transaction', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    const user = userEvent.setup()
    mocks.startCoinjoin.mockRejectedValue({ message: 'coinjoin boom' })

    render(<SendPage walletFileName="wallet.jmdat" />)

    await user.click(screen.getByText('submit-coinjoin'))
    await user.click(screen.getByText('confirm-payment'))

    await waitFor(() => expect(screen.getByText(/send.error_starting_collaborative_transaction/u)).toBeInTheDocument())
    expect(mocks.setCurrentPaymentAttempt).not.toHaveBeenCalled()
    consoleError.mockRestore()
  })

  it('handles errors thrown by the direct transaction', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    const user = userEvent.setup()
    mocks.directSend.mockRejectedValue({ message: 'direct boom' })

    render(<SendPage walletFileName="wallet.jmdat" />)

    await user.click(screen.getByText('submit-direct'))
    await user.click(screen.getByText('confirm-payment'))

    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith(expect.stringContaining('direct boom')))
    consoleError.mockRestore()
  })

  it.each([
    ['direct', 'submit-direct', mocks.directSend],
    ['collaborative', 'submit-coinjoin', mocks.startCoinjoin],
  ])('does not offer to retry a %s send if its response is missing', async (_, submit, request) => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    const user = userEvent.setup()
    request.mockRejectedValue(normalizeAppError(new TypeError('Failed to fetch')))

    render(<SendPage walletFileName="wallet.jmdat" />)
    await user.type(screen.getByLabelText('send-form-input'), '1000')
    await user.click(screen.getByText(submit))
    await user.click(screen.getByText('confirm-payment'))

    expect(await screen.findByText('send.alert_payment_outcome_unknown_title')).toBeInTheDocument()
    expect(screen.queryByText('send.alert_direct_payment_error_hint')).not.toBeInTheDocument()
    expect(screen.getByLabelText('send-form-input')).toHaveValue('')
    expect(mocks.refetchWalletInfo).toHaveBeenCalled()
    consoleError.mockRestore()
  })

  it.each([
    ['direct', 'submit-direct', mocks.directSend],
    ['collaborative', 'submit-coinjoin', mocks.startCoinjoin],
  ])('keeps the form if the backend rejects a %s send', async (_, submit, request) => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    const user = userEvent.setup()
    request.mockRejectedValue(normalizeAppError({ message: 'Insufficient funds' }))

    render(<SendPage walletFileName="wallet.jmdat" />)
    await user.type(screen.getByLabelText('send-form-input'), '1000')
    await user.click(screen.getByText(submit))
    await user.click(screen.getByText('confirm-payment'))

    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith(expect.stringContaining('Insufficient funds')))
    expect(screen.getByLabelText('send-form-input')).toHaveValue('1000')
    consoleError.mockRestore()
  })

  it('succeeds without a matching output or input outpoints', async () => {
    const user = userEvent.setup()
    mocks.directSend.mockResolvedValue({
      txinfo: {
        inputs: [{ outpoint: undefined }, undefined],
        outputs: [{ address: 'bc1qother', value_sats: 5 }],
        txid: 'txid-no-match',
      },
    })

    render(<SendPage walletFileName="wallet.jmdat" />)

    await user.click(screen.getByText('submit-direct'))
    await user.click(screen.getByText('confirm-payment'))

    await waitFor(() => expect(mocks.directSend).toHaveBeenCalled())
    expect(mocks.setWaitForUtxosToBeSpent).toHaveBeenCalledWith([])
  })

  it('succeeds when txinfo has no inputs array', async () => {
    const user = userEvent.setup()
    mocks.directSend.mockResolvedValue({
      txinfo: {
        outputs: [{ address: directValues.destination.address, value_sats: 1_000 }],
        txid: 'txid-no-inputs',
      },
    })

    render(<SendPage walletFileName="wallet.jmdat" />)

    await user.click(screen.getByText('submit-direct'))
    await user.click(screen.getByText('confirm-payment'))

    await waitFor(() => expect(mocks.setWaitForUtxosToBeSpent).toHaveBeenCalledWith([]))
  })

  it('shows the fee config error alert and opens the dialog', async () => {
    const user = userEvent.setup()
    mocks.feeConfigMissing = true

    render(<SendPage walletFileName="wallet.jmdat" />)
    expect(screen.getByText('fee-config-dialog:{"open":false}')).toBeInTheDocument()

    await user.click(screen.getByText('open-fee-config'))
    expect(screen.getByText('fee-config-dialog:{"open":true}')).toBeInTheDocument()
  })

  it('shows the maker running warning', async () => {
    mocks.makerRunning = true

    render(<SendPage walletFileName="wallet.jmdat" />)

    expect(screen.getByText('send.text_maker_running')).toBeInTheDocument()
    expect(screen.getByText('send-form:{"disabled":true}')).toBeInTheDocument()
    await flushActUpdates()
  })

  it('shows the waiting-for-utxos alert and disables the form', async () => {
    mocks.waitForUtxosToBeSpent = ['spent-tx:0']

    render(<SendPage walletFileName="wallet.jmdat" />)

    expect(screen.getByText('send.alert_waiting_utxos_spent')).toBeInTheDocument()
    expect(screen.getByText('send-form:{"disabled":true}')).toBeInTheDocument()
    await flushActUpdates()
  })

  it('shows the taker status of an ended collaborative send until acknowledged, and clears the attempt', async () => {
    const user = userEvent.setup()
    mocks.currentPaymentAttemptPresent = true
    mocks.takerRunning = false

    render(<SendPage walletFileName="wallet.jmdat" />)

    expect(screen.getByText('send.taker_status.title')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'global.abort' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'global.done' }))
    expect(mocks.clearCurrentPaymentAttempt).toHaveBeenCalled()
  })

  it('keeps waiting for the taker to start after the collaborative send has been accepted', async () => {
    mocks.startCoinjoinIsSuccess = true
    mocks.currentPaymentAttemptPresent = true
    mocks.takerRunning = false
    mocks.takerStatus = undefined

    render(<SendPage walletFileName="wallet.jmdat" />)

    expect(screen.getByText('send.alert_collaborative_starting')).toBeInTheDocument()
    expect(screen.queryByText('send.taker_status.title')).not.toBeInTheDocument()
    await flushActUpdates()
  })

  it('shows the outcome of a collaborative send that ended before the taker was observed running', async () => {
    mocks.startCoinjoinIsSuccess = true
    mocks.currentPaymentAttemptPresent = true
    mocks.takerRunning = false
    mocks.takerStatus = 'failed'

    render(<SendPage walletFileName="wallet.jmdat" />)

    expect(screen.queryByText('send.alert_collaborative_starting')).not.toBeInTheDocument()
    expect(screen.getByText('send.taker_status.title')).toBeInTheDocument()
    await flushActUpdates()
  })

  it.each(['failed', 'cancelled'])('keeps the form values of a %s attempt for a retry', async (takerStatus) => {
    const user = userEvent.setup()
    mocks.currentPaymentAttemptPresent = true
    mocks.takerRunning = false
    mocks.takerStatus = takerStatus

    render(<SendPage walletFileName="wallet.jmdat" />)

    expect(screen.getByText('send-form-initial-address:none')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'global.done' }))
    expect(
      screen.getByText(`send-form-initial-address:${collaborativeValues.data.destination.address}`),
    ).toBeInTheDocument()
  })

  it('allows to acknowledge an ended attempt while an unrelated taker is running', async () => {
    const user = userEvent.setup()
    mocks.currentPaymentAttemptPresent = true
    mocks.currentPaymentAttemptEnded = true
    mocks.takerRunning = true
    mocks.takerStatus = 'failed'

    render(<SendPage walletFileName="wallet.jmdat" />)

    expect(screen.getByText('send.taker_status.status_failed')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'global.abort' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'global.done' }))
    expect(mocks.clearCurrentPaymentAttempt).toHaveBeenCalled()
  })

  it.each(['failed', 'cancelled'])(
    'does not keep the form values of a %s attempt that reports a txid',
    async (takerStatus) => {
      const user = userEvent.setup()
      mocks.currentPaymentAttemptPresent = true
      mocks.takerRunning = false
      mocks.takerStatus = takerStatus
      mocks.takerTxid = 'ab'.repeat(32)

      render(<SendPage walletFileName="wallet.jmdat" />)

      await user.click(screen.getByRole('button', { name: 'global.done' }))
      expect(screen.getByText('send-form-initial-address:none')).toBeInTheDocument()
    },
  )

  it('allows to acknowledge the outcome once the wallet info has been reloaded', async () => {
    mocks.currentPaymentAttemptPresent = true
    mocks.takerRunning = false
    mocks.takerStatus = 'complete'
    mocks.walletInfoIsFetching = true

    const { rerender } = render(<SendPage walletFileName="wallet.jmdat" />)
    expect(screen.getByRole('button', { name: 'global.done' })).toBeDisabled()

    mocks.walletInfoIsFetching = false
    rerender(<SendPage walletFileName="wallet.jmdat" />)
    expect(screen.getByRole('button', { name: 'global.done' })).toBeEnabled()
    await flushActUpdates()
  })

  it('keeps the form disabled until the outcome of an attempt is acknowledged', async () => {
    const user = userEvent.setup()
    mocks.currentPaymentAttemptPresent = true
    mocks.takerRunning = false
    mocks.takerStatus = 'failed'
    mocks.clearCurrentPaymentAttempt.mockImplementation(() => {
      mocks.currentPaymentAttemptPresent = false
    })

    render(<SendPage walletFileName="wallet.jmdat" />)
    expect(screen.getByText('send-form:{"disabled":true}')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'global.done' }))
    expect(screen.getByText('send-form:{"disabled":false}')).toBeInTheDocument()
    expect(screen.queryByText('send.taker_status.title')).not.toBeInTheDocument()
  })

  it('does not offer to abort or acknowledge a running attempt without an outcome', async () => {
    mocks.currentPaymentAttemptPresent = true
    mocks.takerRunning = true
    mocks.takerStatus = 'failed'

    render(<SendPage walletFileName="wallet.jmdat" />)

    // the taker is still shutting down
    expect(screen.getByText('send.taker_status.status_failed')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'global.abort' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'global.done' })).not.toBeInTheDocument()
    await flushActUpdates()
  })

  it('does not restore the pinned utxos of a failed sweep attempt', async () => {
    const user = userEvent.setup()
    mocks.currentPaymentAttemptPresent = true
    mocks.currentPaymentAttemptIsSweep = true
    mocks.takerRunning = false
    mocks.takerStatus = 'failed'

    render(<SendPage walletFileName="wallet.jmdat" />)

    await user.click(screen.getByRole('button', { name: 'global.done' }))
    expect(
      screen.getByText(`send-form-initial-address:${collaborativeSweepValues.data.destination.address}`),
    ).toBeInTheDocument()
    expect(screen.getByText('send-form-initial-amount:none')).toBeInTheDocument()
  })

  it('does not allow to acknowledge the outcome while the wallet info is being reloaded', async () => {
    mocks.currentPaymentAttemptPresent = true
    mocks.takerRunning = false
    mocks.takerStatus = 'complete'
    mocks.walletInfoIsFetching = true

    render(<SendPage walletFileName="wallet.jmdat" />)

    expect(screen.getByRole('button', { name: 'global.done' })).toBeDisabled()
    await flushActUpdates()
  })

  it.each(['complete', undefined])('resets the form values after an attempt with outcome %s', async (takerStatus) => {
    const user = userEvent.setup()
    mocks.currentPaymentAttemptPresent = true
    mocks.takerRunning = false
    mocks.takerStatus = takerStatus

    render(<SendPage walletFileName="wallet.jmdat" />)

    await user.click(screen.getByRole('button', { name: 'global.done' }))
    expect(screen.getByText('send-form-initial-address:none')).toBeInTheDocument()
  })

  it('handles errors loading minimum makers config', async () => {
    mocks.fetchIfMissing.mockRejectedValue({ message: 'config boom' })

    render(<SendPage walletFileName="wallet.jmdat" />)

    await waitFor(() =>
      expect(mocks.toastError).toHaveBeenCalledWith('send.error_loading_min_makers_failed:{"reason":"config boom"}'),
    )
  })

  it('ignores an invalid minimum makers config value', async () => {
    mocks.fetchIfMissing.mockResolvedValue({ value: '0' })

    render(<SendPage walletFileName="wallet.jmdat" />)

    await waitFor(() => expect(mocks.fetchIfMissing).toHaveBeenCalled())
    expect(mocks.toastError).not.toHaveBeenCalled()
  })

  it('ignores a missing minimum makers config value', async () => {
    mocks.fetchIfMissing.mockResolvedValue({ value: undefined })

    render(<SendPage walletFileName="wallet.jmdat" />)

    await waitFor(() => expect(mocks.fetchIfMissing).toHaveBeenCalled())
    expect(mocks.toastError).not.toHaveBeenCalled()
  })
})
