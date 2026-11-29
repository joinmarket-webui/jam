import { describe, expect, it } from 'vitest'

// Animations must respect `prefers-reduced-motion`: use `motion-safe:animate-*`
// (or hide the animated element with `motion-reduce:hidden`).
// The shared building blocks in `./ui/` are not covered here.
const sources = import.meta.glob<string>(['./**/*.tsx', '!./ui/*.tsx', '!./**/*.test.tsx', '!./**/*.stories.tsx'], {
  query: '?raw',
  import: 'default',
  eager: true,
})

// TODO: remove once #1691 (which changes this file) is merged and the refresh icon is fixed
const KNOWN_EXCEPTIONS = new Set(['./earn/report/EarnReportContent.tsx'])

// a class like `animate-pulse`, but not `motion-safe:animate-pulse`
const ANIMATION_CLASS = /(?:^|[^\w:-])animate-(?:spin|pulse|bounce|ping|shake|in)\b/g

const unguardedAnimations = (source: string) =>
  source
    .split('\n')
    .flatMap((line, index) =>
      line.includes('motion-reduce:hidden')
        ? []
        : [...line.matchAll(ANIMATION_CLASS)].map(() => `${index + 1}: ${line.trim()}`),
    )

describe('reduced motion', () => {
  it('finds the component sources', () => {
    expect(Object.keys(sources).length).toBeGreaterThan(50)
  })

  it.each(Object.entries(sources).filter(([path]) => !KNOWN_EXCEPTIONS.has(path)))(
    '%s only animates if the user does not prefer reduced motion',
    (_, source) => {
      expect(unguardedAnimations(source)).toEqual([])
    },
  )
})
