import { useSyncExternalStore } from 'react'
import { JAM_DEFAULT_THEME } from '@/constants/jam'

export type Theme = 'light' | 'dark'

// keep in sync with `public/theme.js`, which applies the stored theme before the first paint
const THEME_STORAGE_KEY = 'theme'

const parseTheme = (value: string | null): Theme => (value === 'light' || value === 'dark' ? value : JAM_DEFAULT_THEME)

const readStoredTheme = (): Theme => {
  try {
    return parseTheme(localStorage.getItem(THEME_STORAGE_KEY))
  } catch {
    return JAM_DEFAULT_THEME
  }
}

const applyTheme = (theme: Theme) => {
  document.documentElement.dataset.theme = theme
  document.documentElement.style.colorScheme = theme
}

let currentTheme = readStoredTheme()
const listeners = new Set<() => void>()

const updateTheme = (theme: Theme) => {
  currentTheme = theme
  applyTheme(theme)
  listeners.forEach((listener) => listener())
}

export const setTheme = (theme: Theme) => {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme)
  } catch {
    // the theme is still applied, it is just not remembered
  }
  updateTheme(theme)
}

const onStorage = (event: StorageEvent) => {
  if (event.key !== THEME_STORAGE_KEY) return
  updateTheme(parseTheme(event.newValue))
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  if (listeners.size === 1) window.addEventListener('storage', onStorage)
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) window.removeEventListener('storage', onStorage)
  }
}

const getTheme = () => currentTheme

export function useTheme() {
  const theme = useSyncExternalStore(subscribe, getTheme)
  return { theme, setTheme }
}
