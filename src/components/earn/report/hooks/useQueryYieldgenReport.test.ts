import { renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { useQueryYieldgenReport } from './useQueryYieldgenReport'

type QueryOptions = {
  queryFn: (context: { signal: AbortSignal }) => Promise<unknown>
  enabled?: boolean
}

const yieldgenreportMock = vi.fn<() => Promise<{ data?: unknown; error?: unknown; response?: { status: number } }>>()
const parserMock = vi.fn((lines: string[]) => lines)
let capturedOptions: QueryOptions

vi.mock('@tanstack/react-query', () => ({
  useQuery: (options: QueryOptions) => {
    capturedOptions = options
    return { data: undefined }
  },
}))

vi.mock('@joinmarket-webui/joinmarket-api-ts/@tanstack/react-query', () => ({
  yieldgenreportQueryKey: () => ['yieldgenreport'],
}))

vi.mock('@joinmarket-webui/joinmarket-api-ts/jm', () => ({
  yieldgenreport: () => yieldgenreportMock(),
}))

vi.mock('@/components/earn/report/hooks/earnReportParser', () => ({
  yieldgenReportToEarnReportEntries: (lines: string[]) => parserMock(lines),
}))

vi.mock('@/hooks/useApiClient', () => ({
  useApiClient: () => ({}),
}))

const runQueryFn = () => capturedOptions.queryFn({ signal: new AbortController().signal })

describe('useQueryYieldgenReport', () => {
  it('parses the yigen_data wrapped format', async () => {
    yieldgenreportMock.mockResolvedValue({ data: { yigen_data: ['a', 'b'] } })
    renderHook(() => useQueryYieldgenReport())

    await expect(runQueryFn()).resolves.toEqual(['a', 'b'])
    expect(parserMock).toHaveBeenCalledWith(['a', 'b'])
  })

  it('empty array if yigen_data is undefined', async () => {
    yieldgenreportMock.mockResolvedValue({ data: { yigen_data: undefined } })
    renderHook(() => useQueryYieldgenReport())

    await expect(runQueryFn()).resolves.toEqual([])
    expect(parserMock).toHaveBeenCalledWith([])
  })

  it('propagates a thrown network error', async () => {
    const error = new Error('Network unavailable')
    yieldgenreportMock.mockRejectedValue(error)
    renderHook(() => useQueryYieldgenReport())

    await expect(runQueryFn()).rejects.toBe(error)
  })

  it('rethrows a thrown error', async () => {
    yieldgenreportMock.mockRejectedValue({ status: 500 })
    renderHook(() => useQueryYieldgenReport())

    await expect(runQueryFn()).rejects.toEqual({ status: 500 })
  })

  it.each([401, 500, 503])('rejects an HTTP %i error result', async (status) => {
    const error = { message: 'Report unavailable' }
    yieldgenreportMock.mockResolvedValue({ error, response: { status } })
    renderHook(() => useQueryYieldgenReport())
    await expect(runQueryFn()).rejects.toMatchObject({ message: 'Report unavailable', cause: error })
  })

  // NG answers an empty report with a header-only 200; a 404 means no wallet is loaded or the history is unreadable
  it('rejects an HTTP 404 error result instead of reporting no earnings', async () => {
    const error = { message: 'No wallet loaded.' }
    yieldgenreportMock.mockResolvedValue({ error, response: { status: 404 } })
    renderHook(() => useQueryYieldgenReport())
    await expect(runQueryFn()).rejects.toMatchObject({ message: 'No wallet loaded.', cause: error })
  })

  it('passes enabled through to useQuery', () => {
    yieldgenreportMock.mockResolvedValue({ data: [] })
    renderHook(() => useQueryYieldgenReport({ enabled: false }))

    expect(capturedOptions.enabled).toBe(false)
  })
})
