import { describe, expect, it } from 'vitest'
import { withTimeZone } from '@/test/withTimeZone'
import { filterEarnReportEntries, isCustomDateRangeReversed } from './dateRange'
import type { EarnReportEntry } from './hooks/useQueryYieldgenReport'

const entry = (timestamp: Date): EarnReportEntry => ({
  timestamp,
  cjTotalAmount: null,
  inputCount: null,
  inputAmount: null,
  fee: null,
  earnedAmount: null,
  confirmationDuration: null,
  notes: null,
})

describe('filterEarnReportEntries', () => {
  it('detects a reversed custom date range only when both dates are valid', () => {
    expect(isCustomDateRangeReversed({ startDate: '2026-11-27', endDate: '2026-01-01' })).toBe(true)
    expect(isCustomDateRangeReversed({ startDate: '2026-01-01', endDate: '2026-11-27' })).toBe(false)
    expect(isCustomDateRangeReversed({ startDate: '2026-11-27', endDate: '' })).toBe(false)
  })

  it('includes entries on both custom range boundary days', () => {
    withTimeZone('America/New_York', () => {
      const entries = [
        entry(new Date(2026, 10, 25, 23, 59, 59, 999)),
        entry(new Date(2026, 10, 26, 0, 0, 0, 0)),
        entry(new Date(2026, 10, 30, 23, 59, 59, 999)),
        entry(new Date(2026, 11, 1, 0, 0, 0, 0)),
      ]

      const result = filterEarnReportEntries(
        entries,
        'custom',
        { startDate: '2026-11-26', endDate: '2026-11-30' },
        new Date(2026, 11, 1, 12),
      )

      expect(result).toEqual(entries.slice(1, 3))
    })
  })

  it('returns no entries when the custom range is reversed', () => {
    const result = filterEarnReportEntries(
      [entry(new Date('2026-11-26T12:00:00Z'))],
      'custom',
      { startDate: '2026-11-30', endDate: '2026-11-26' },
      new Date('2026-12-01T12:00:00Z'),
    )

    expect(result).toEqual([])
  })
})
