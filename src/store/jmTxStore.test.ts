import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { JmTxInfo } from './jmTxStore'
import { jmTxStore, useJmTxStore } from './jmTxStore'

const tx = (txid: string) => ({ txid }) as JmTxInfo

describe('jmTxStore', () => {
  beforeEach(() => {
    sessionStorage.clear()
    jmTxStore.setState({ state: {} })
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'))
  })

  it('adds and updates tracked transactions', () => {
    jmTxStore.getState().add(tx('abc'))

    expect(jmTxStore.getState().get('abc')).toEqual(tx('abc'))
    expect(jmTxStore.getState().get('missing')).toBeUndefined()
    expect(jmTxStore.getState().state.abc.insertedAt).toBe(Date.UTC(2026, 0, 1))

    vi.setSystemTime(new Date('2026-01-02T00:00:00Z'))
    jmTxStore.getState().add({ ...tx('abc'), outs: [] } as JmTxInfo)

    expect(jmTxStore.getState().state.abc.insertedAt).toBe(Date.UTC(2026, 0, 1))
    expect(jmTxStore.getState().state.abc.updatedAt).toBe(Date.UTC(2026, 0, 2))
  })

  it('selects the stored transactions with useJmTxStore', () => {
    const { result } = renderHook(() => useJmTxStore((store) => store.state))
    expect(result.current).toEqual({})

    act(() => jmTxStore.getState().add(tx('abc')))

    expect(Object.keys(result.current)).toEqual(['abc'])
  })
})
