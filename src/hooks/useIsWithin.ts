import { useEffect, useState } from 'react'
import type { Milliseconds } from '@/types/global'

/**
 * Tells whether less than `duration` has passed since `since` (a timestamp),
 * e.g. to show a short-lived state long enough to be noticed.
 */
export const useIsWithin = (since: number | undefined, duration: Milliseconds): boolean => {
  const [expiredSince, setExpiredSince] = useState<number>()

  useEffect(() => {
    if (since === undefined) return
    const timer = setTimeout(() => setExpiredSince(since), Math.max(0, since + duration - Date.now()))
    return () => clearTimeout(timer)
  }, [since, duration])

  return since !== undefined && expiredSince !== since
}
