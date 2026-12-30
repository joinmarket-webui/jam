import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { LogsContent } from './LogsContent'

const mocks = vi.hoisted(() => ({
  logState: {
    alert: undefined as { variant: 'destructive' | 'warning'; message: string } | undefined,
    fileName: 'jmwalletd_stdout.log',
    isInitialized: true,
    isFetching: false,
    canRetry: false,
    logFileContent: undefined as string | undefined,
    refresh: vi.fn(),
  },
  useJmwalletdStdoutLogMock: vi.fn(),
  lastLogViewerProps: undefined as
    | {
        fileName: string
        value: string
        refresh: () => Promise<void>
        enableAutoFollow?: boolean
        onToggleAutoFollow?: (enabled: boolean) => void
      }
    | undefined,
}))

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}))

vi.mock('@/components/logging/useJmwalletdStdoutLog', () => ({
  useJmwalletdStdoutLog: (parameters: unknown) => {
    mocks.useJmwalletdStdoutLogMock(parameters)
    return mocks.logState
  },
}))

vi.mock('@/components/logging/LogViewer', () => ({
  LogViewer: (props: {
    fileName: string
    value: string
    refresh: () => Promise<void>
    enableAutoFollow?: boolean
    onToggleAutoFollow?: (enabled: boolean) => void
  }) => {
    mocks.lastLogViewerProps = props
    return (
      <div>
        viewer:{props.fileName}:{props.value}
        <button
          type="button"
          data-testid="toggle-autofollow"
          onClick={() => props.onToggleAutoFollow?.(!props.enableAutoFollow)}
        >
          toggle
        </button>
      </div>
    )
  },
}))

describe('LogsContent', () => {
  beforeEach(() => {
    mocks.logState.alert = undefined
    mocks.logState.fileName = 'jmwalletd_stdout.log'
    mocks.logState.isInitialized = true
    mocks.logState.isFetching = false
    mocks.logState.canRetry = false
    mocks.logState.logFileContent = 'log body'
    mocks.logState.refresh.mockReset()
    mocks.useJmwalletdStdoutLogMock.mockClear()
    mocks.lastLogViewerProps = undefined
  })

  it('shows a loading state before logs initialize', () => {
    mocks.logState.isInitialized = false

    render(<LogsContent enabled={true} />)

    expect(screen.getByText('global.loading')).toBeInTheDocument()
  })

  it('renders alerts and log content after initialization', () => {
    mocks.logState.alert = {
      variant: 'warning',
      message: 'log loading failed',
    }

    render(<LogsContent enabled={true} />)

    expect(screen.getByText('log loading failed')).toBeInTheDocument()
    expect(screen.getByText('viewer:jmwalletd_stdout.log:log body')).toBeInTheDocument()
  })

  it('keeps the viewer controls available when the log file is empty', async () => {
    const user = userEvent.setup()
    mocks.logState.logFileContent = ''

    render(<LogsContent enabled={true} />)

    await user.click(screen.getByTestId('toggle-autofollow'))
    expect(mocks.lastLogViewerProps?.enableAutoFollow).toBe(true)
  })

  it('allows retrying a failed initial request and disables retry while fetching', async () => {
    const user = userEvent.setup()
    mocks.logState.logFileContent = undefined
    mocks.logState.alert = { variant: 'warning', message: 'log loading failed' }
    mocks.logState.canRetry = true

    const { rerender } = render(<LogsContent enabled={true} />)

    const retry = screen.getByRole('button', { name: 'global.retry' })
    await user.click(retry)
    expect(mocks.logState.refresh).toHaveBeenCalledOnce()

    mocks.logState.isFetching = true
    rerender(<LogsContent enabled={true} />)
    expect(retry).toBeDisabled()
  })

  it('does not render the viewer without content', () => {
    mocks.logState.logFileContent = undefined

    render(<LogsContent enabled={true} />)

    expect(screen.queryByText(/viewer:/u)).not.toBeInTheDocument()
  })

  it('manages auto-follow toggle state and connects to log hook and viewer', async () => {
    const user = userEvent.setup()

    render(<LogsContent enabled={true} />)

    expect(mocks.useJmwalletdStdoutLogMock).toHaveBeenLastCalledWith({
      enabled: true,
      enableAutoFollow: false,
    })
    expect(mocks.lastLogViewerProps?.enableAutoFollow).toBe(false)

    await user.click(screen.getByTestId('toggle-autofollow'))

    expect(mocks.useJmwalletdStdoutLogMock).toHaveBeenLastCalledWith({
      enabled: true,
      enableAutoFollow: true,
    })
    expect(mocks.lastLogViewerProps?.enableAutoFollow).toBe(true)
  })
})
