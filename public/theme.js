// Applies the stored theme before the first paint, so the page does not flash in the wrong theme.
// The default theme comes from the `data-theme` attribute in `index.html`.
// Keep in sync with `src/hooks/useTheme.ts`.
// This file has no content hash and may be cached as immutable: bump `?v=` in `index.html` on every change.
;(function () {
  var root = document.documentElement
  var theme = root.dataset.theme === 'light' ? 'light' : 'dark'
  try {
    var stored = localStorage.getItem('theme')
    if (stored === 'light' || stored === 'dark') theme = stored
  } catch (error) {
    // keep the default theme
  }
  root.dataset.theme = theme
  root.style.colorScheme = theme
})()
