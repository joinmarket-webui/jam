import { useQuery } from '@tanstack/react-query'
import { renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useRefreshSession } from './useRefreshSession'

vi.mock('@joinmarket-webui/joinmarket-api-ts/@tanstack/react-query', () => ({
  sessionOptions: vi.fn(() => ({
    queryKey: ['session'],
    queryFn: vi.fn(),
  })),
}))

vi.mock('@tanstack/react-query', () => ({
  useQuery: vi.fn(),
}))

vi.mock('@/hooks/useApiClient', () => ({
  useApiClient: () => ({}),
}))

vi.mock('@/lib/queryClient', () => ({
  withQueryDelay: (queryFn: unknown) => queryFn,
}))

describe('useRefreshSession', () => {
  beforeEach(() => {
    vi.mocked(useQuery).mockReset()
  })

  it('observes the shared session query with the given interval', () => {
    renderHook(() => useRefreshSession({ enabled: true, refetchInterval: 5_000 }))

    expect(useQuery).toHaveBeenCalledWith(
      expect.objectContaining({
        queryKey: ['session'],
        enabled: true,
        refetchInterval: 5_000,
      }),
    )
  })

  it('passes the enabled flag to the query', () => {
    renderHook(() => useRefreshSession({ enabled: false, refetchInterval: 5_000 }))

    expect(useQuery).toHaveBeenCalledWith(expect.objectContaining({ enabled: false }))
  })
})
