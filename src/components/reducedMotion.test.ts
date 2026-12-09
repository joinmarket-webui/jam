import { describe, expect, it } from 'vitest'

// Animations that move must respect `prefers-reduced-motion`: use `motion-safe:` (or hide the
// animated element with `motion-reduce:hidden`).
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

const MOVING_ANIMATION = /^animate-(?:spin|bounce|ping|shake)$/
const ENTER_EXIT_ANIMATION = /^animate-(?:in|out)$/
// effects of `animate-in`/`animate-out` that move, e.g. `blur-in-10` or `slide-in-from-bottom`
const MOVING_EFFECT = /^(?:blur|zoom|spin|slide)-(?:in|out)\b/

// a class with its variants, e.g. `hover:motion-safe:animate-bounce`
const toClass = (token: string) => {
  const parts = token.split(':')
  return { utility: parts.at(-1) ?? '', motionSafe: parts.slice(0, -1).includes('motion-safe') }
}

const isUnguardedMovingAnimation = (line: string) => {
  if (line.includes('motion-reduce:hidden')) return false
  const classes = line.split(/[\s"'`{}(),]+/).map((it) => toClass(it))
  const hasMotionSafeEnterExit = classes.some((it) => it.motionSafe && ENTER_EXIT_ANIMATION.test(it.utility))
  return classes.some(
    (it) =>
      !it.motionSafe &&
      (MOVING_ANIMATION.test(it.utility) || (MOVING_EFFECT.test(it.utility) && !hasMotionSafeEnterExit)),
  )
}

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

  it('flags animations with other variants', () => {
    expect(isUnguardedMovingAnimation(`<Button className="hover:animate-bounce" />`)).toBe(true)
    expect(isUnguardedMovingAnimation(`<Button className="hover:[&>svg]:motion-safe:animate-bounce" />`)).toBe(false)
  })

  it('flags moving effects of the base dialog animation', () => {
    expect(isUnguardedMovingAnimation(`<DialogContent className="data-[state=open]:slide-in-from-bottom" />`)).toBe(
      true,
    )
    expect(
      isUnguardedMovingAnimation(`<DialogContent className="motion-safe:data-[state=open]:slide-in-from-bottom" />`),
    ).toBe(false)
  })

  it.each(Object.entries(sources).filter(([path]) => !KNOWN_EXCEPTIONS.has(path)))(
    '%s only moves if the user does not prefer reduced motion',
    (_, source) => {
      expect(unguardedMovingAnimations(source)).toEqual([])
    },
  )
})
