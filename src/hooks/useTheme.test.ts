import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { JAM_DEFAULT_THEME } from '@/constants/jam'

// the hook keeps the current theme in module state - import a fresh module for every test
const importUseTheme = async () => {
  const { useTheme } = await import('./useTheme')
  return useTheme
}

const otherTheme = JAM_DEFAULT_THEME === 'dark' ? 'light' : 'dark'

describe('useTheme', () => {
  beforeEach(() => {
    vi.resetModules()
    localStorage.clear()
    delete document.documentElement.dataset.theme
    document.documentElement.style.colorScheme = ''
  })

  afterEach(() => {
    localStorage.clear()
  })

  it('uses the default theme when no theme is stored', async () => {
    const useTheme = await importUseTheme()
    const { result } = renderHook(() => useTheme())
    expect(result.current.theme).toBe(JAM_DEFAULT_THEME)
  })

  it('uses the stored theme', async () => {
    localStorage.setItem('theme', otherTheme)
    const useTheme = await importUseTheme()
    const { result } = renderHook(() => useTheme())
    expect(result.current.theme).toBe(otherTheme)
  })

  it('ignores an unknown stored theme', async () => {
    localStorage.setItem('theme', 'system')
    const useTheme = await importUseTheme()
    const { result } = renderHook(() => useTheme())
    expect(result.current.theme).toBe(JAM_DEFAULT_THEME)
  })

  it('switches, stores and applies the theme', async () => {
    const useTheme = await importUseTheme()
    const first = renderHook(() => useTheme())
    const second = renderHook(() => useTheme())

    act(() => first.result.current.setTheme(otherTheme))

    expect(first.result.current.theme).toBe(otherTheme)
    expect(second.result.current.theme).toBe(otherTheme)
    expect(localStorage.getItem('theme')).toBe(otherTheme)
    expect(document.documentElement.dataset.theme).toBe(otherTheme)
    expect(document.documentElement.style.colorScheme).toBe(otherTheme)
  })

  it('follows a theme change made in another tab', async () => {
    const useTheme = await importUseTheme()
    const { result } = renderHook(() => useTheme())

    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: 'theme', newValue: otherTheme }))
    })

    expect(result.current.theme).toBe(otherTheme)
    expect(document.documentElement.dataset.theme).toBe(otherTheme)
  })

  it('ignores changes of other storage keys made in another tab', async () => {
    const useTheme = await importUseTheme()
    const { result } = renderHook(() => useTheme())

    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: 'not-the-theme', newValue: otherTheme }))
    })

    expect(result.current.theme).toBe(JAM_DEFAULT_THEME)
  })
})
