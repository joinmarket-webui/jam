import fs from 'node:fs'
import path from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'

// `public/theme.js` runs before the app to apply the theme before the first paint
const themeScript = fs.readFileSync(path.resolve(import.meta.dirname, '../../public/theme.js'), 'utf8')
// evaluates the static script of the repository, just like the browser does
// eslint-disable-next-line @typescript-eslint/no-implied-eval
const runThemeScript = new Function(themeScript) as () => void

const root = document.documentElement

describe('public/theme.js', () => {
  beforeEach(() => {
    localStorage.clear()
    delete root.dataset.theme
    root.style.colorScheme = ''
  })

  it('applies the stored theme', () => {
    root.dataset.theme = 'dark'
    localStorage.setItem('theme', 'light')
    runThemeScript()
    expect(root.dataset.theme).toBe('light')
    expect(root.style.colorScheme).toBe('light')
  })

  it('keeps the default theme of the page when no theme is stored', () => {
    root.dataset.theme = 'light'
    runThemeScript()
    expect(root.dataset.theme).toBe('light')
    expect(root.style.colorScheme).toBe('light')
  })

  it('keeps the default theme of the page when the stored theme is unknown', () => {
    root.dataset.theme = 'light'
    localStorage.setItem('theme', 'system')
    runThemeScript()
    expect(root.dataset.theme).toBe('light')
  })

  it('falls back to the dark theme when the default theme of the page is unknown', () => {
    root.dataset.theme = '%VITE_JAM_DEFAULT_THEME%'
    runThemeScript()
    expect(root.dataset.theme).toBe('dark')
    expect(root.style.colorScheme).toBe('dark')
  })
})
