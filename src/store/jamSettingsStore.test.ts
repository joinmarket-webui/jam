import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import {
  jamSettingsStore,
  useDeveloperMode,
  useExpertFeatureEnabled,
  useExpertFeatures,
  useJamSettingsStore,
  usePreviewFeatureEnabled,
  usePreviewFeatures,
} from './jamSettingsStore'

describe('jamSettingsStore', () => {
  beforeEach(() => {
    localStorage.clear()
    jamSettingsStore.getState().clear()
  })

  it('should update display settings without replacing existing state', () => {
    jamSettingsStore.getState().update({ currencyUnit: 'btc', privateMode: true })

    expect(jamSettingsStore.getState().state).toMatchObject({
      addressChunking: true,
      currencyUnit: 'btc',
      privateMode: true,
    })
  })

  it('should reset display settings to their initial values', () => {
    jamSettingsStore.getState().update({ addressChunking: false, currencyUnit: 'btc', privateMode: true })
    jamSettingsStore.getState().clear()

    expect(jamSettingsStore.getState().state).toMatchObject({
      addressChunking: true,
      currencyUnit: 'sats',
      privateMode: false,
    })
  })
})

describe('useJamSettingsStore', () => {
  beforeEach(() => {
    localStorage.clear()
    jamSettingsStore.getState().clear()
  })

  it('selects from the settings and follows their changes', () => {
    const { result } = renderHook(() => useJamSettingsStore((store) => store.state.currencyUnit))
    expect(result.current).toBe('sats')

    act(() => jamSettingsStore.getState().update({ currencyUnit: 'btc' }))
    expect(result.current).toBe('btc')

    act(() => jamSettingsStore.getState().clear())
    expect(result.current).toBe('sats')
  })

  it('does not rerender when another setting changes', () => {
    let renderCount = 0
    renderHook(() => {
      renderCount++
      return useJamSettingsStore((store) => store.state.currencyUnit)
    })
    const renderCountBefore = renderCount

    act(() => jamSettingsStore.getState().update({ privateMode: true }))

    expect(renderCount).toBe(renderCountBefore)
  })

  it('backs the developer mode, preview feature and expert feature hooks', () => {
    const { result } = renderHook(() => ({
      developerMode: useDeveloperMode(),
      previewFeatures: usePreviewFeatures(),
      txHistoryEnabled: usePreviewFeatureEnabled('tx-history'),
      expertFeatures: useExpertFeatures(),
      customEarnFeeValuesEnabled: useExpertFeatureEnabled('custom-earn-fee-values'),
    }))

    act(() =>
      jamSettingsStore.getState().update({
        developerMode: true,
        previewFeatures: { 'tx-history': true },
        expertFeatures: { 'custom-earn-fee-values': true },
      }),
    )
    expect(result.current).toEqual({
      developerMode: { enabled: true },
      previewFeatures: { 'tx-history': true },
      txHistoryEnabled: true,
      expertFeatures: { 'custom-earn-fee-values': true },
      customEarnFeeValuesEnabled: true,
    })

    act(() =>
      jamSettingsStore
        .getState()
        .update({ developerMode: false, previewFeatures: undefined, expertFeatures: undefined }),
    )
    expect(result.current).toEqual({
      developerMode: { enabled: false },
      previewFeatures: undefined,
      txHistoryEnabled: undefined,
      expertFeatures: undefined,
      customEarnFeeValuesEnabled: undefined,
    })
  })
})
