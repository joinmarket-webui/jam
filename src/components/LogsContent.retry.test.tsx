import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { authStore } from '@/store/authStore'
import { LogsContent } from './LogsContent'

const mocks = vi.hoisted(() => ({ fetchLogs: vi.fn<() => Promise<string>>() }))

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))

vi.mock('@joinmarket-webui/joinmarket-api-ts/@tanstack/react-query', () => ({
  getlogsOptions: () => ({ queryKey: ['getlogs'], queryFn: mocks.fetchLogs }),
}))

vi.mock('@/hooks/useApiClient', () => ({
  useApiClient: () => ({}),
}))

vi.mock('@/components/logging/LogViewer', () => ({
  LogViewer: ({ value }: { value: string }) => <div>viewer:{value}</div>,
}))

const renderLogs = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <LogsContent enabled={true} />
    </QueryClientProvider>,
  )

describe('LogsContent retry', () => {
  beforeEach(() => {
    mocks.fetchLogs.mockReset()
    authStore.getState().update({
      auth: { token: 'token', refresh_token: 'refresh', expiresAt: Date.now() + 1_800_000 },
    })
  })

  it('keeps a disabled retry button visible until the retry answers', async () => {
    const user = userEvent.setup()
    const answerRetry = vi.fn<(log: string) => void>()
    mocks.fetchLogs.mockRejectedValueOnce(new Error('unavailable'))
    mocks.fetchLogs.mockReturnValueOnce(new Promise((resolve) => answerRetry.mockImplementation(resolve)))

    renderLogs()
    await user.click(await screen.findByRole('button', { name: 'global.retry' }))

    expect(await screen.findByRole('button', { name: 'global.retry' })).toBeDisabled()

    answerRetry('log body')
    expect(await screen.findByText('viewer:log body')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'global.retry' })).not.toBeInTheDocument()
  })

  it('does not offer a retry during the first request', () => {
    mocks.fetchLogs.mockReturnValueOnce(new Promise(() => undefined))

    renderLogs()

    expect(screen.getByText('global.loading')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'global.retry' })).not.toBeInTheDocument()
  })
})
