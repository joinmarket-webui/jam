import { describe, expect, it } from 'vitest'

// Animations that move must respect `prefers-reduced-motion`: use `motion-safe:animate-*`
// (or hide the animated element with `motion-reduce:hidden`).
// Changes of opacity or color (e.g. `animate-pulse`, `animate-in fade-in`) are not motion and may stay,
// see https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions
// Blurring is treated as motion, as an erratum to the definition counts it.
// The shared building blocks in `./ui/` are not covered here.
const sources = import.meta.glob<string>(['./**/*.tsx', '!./ui/*.tsx', '!./**/*.test.tsx', '!./**/*.stories.tsx'], {
  query: '?raw',
  import: 'default',
  eager: true,
})

// TODO: remove once #1691 (which changes this file) is merged and the refresh icon is fixed
const KNOWN_EXCEPTIONS = new Set(['./earn/report/EarnReportContent.tsx'])

// a class like `animate-spin`, but not `motion-safe:animate-spin`
const MOVING_ANIMATION = /(?:^|[^\w:-])animate-(?:spin|bounce|ping|shake)\b/
const ENTER_ANIMATION = /(?:^|[^\w:-])animate-in\b/
const MOVING_ENTER_EFFECT = /\b(?:blur|zoom|slide|spin)-in\b/

const isUnguardedMovingAnimation = (line: string) =>
  !line.includes('motion-reduce:hidden') &&
  (MOVING_ANIMATION.test(line) || (ENTER_ANIMATION.test(line) && MOVING_ENTER_EFFECT.test(line)))

const unguardedMovingAnimations = (source: string) =>
  source
    .split('\n')
    .flatMap((line, index) => (isUnguardedMovingAnimation(line) ? [`${index + 1}: ${line.trim()}`] : []))

describe('reduced motion', () => {
  it('finds the component sources', () => {
    expect(Object.keys(sources).length).toBeGreaterThan(50)
  })

  it('lets changes of opacity through but flags animations that move', () => {
    expect(isUnguardedMovingAnimation(`<div className="animate-pulse" />`)).toBe(false)
    expect(isUnguardedMovingAnimation(`<div className="animate-in fade-in" />`)).toBe(false)
    expect(isUnguardedMovingAnimation(`<div className="animate-in blur-in-10" />`)).toBe(true)
    expect(isUnguardedMovingAnimation(`<div className="motion-safe:animate-in blur-in-10" />`)).toBe(false)
    expect(isUnguardedMovingAnimation(`<Icon className={loading ? 'animate-spin' : undefined} />`)).toBe(true)
    expect(isUnguardedMovingAnimation(`<Icon className="animate-spin motion-reduce:hidden" />`)).toBe(false)
    expect(isUnguardedMovingAnimation(`<Button className="motion-safe:animate-shake" />`)).toBe(false)
  })

  it.each(Object.entries(sources).filter(([path]) => !KNOWN_EXCEPTIONS.has(path)))(
    '%s only moves if the user does not prefer reduced motion',
    (_, source) => {
      expect(unguardedMovingAnimations(source)).toEqual([])
    },
  )
})
