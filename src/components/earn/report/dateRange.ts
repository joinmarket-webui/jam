import type { EarnReportEntry } from './hooks/useQueryYieldgenReport'

export type EarnReportDateFilter = 'all' | 'last30days' | 'last90days' | 'custom'

export interface CustomDateRange {
  startDate: string
  endDate: string
}

const startOfLocalDay = (year: number, month: number, day: number): number => new Date(year, month, day).getTime()

const parseDateInput = (value: string): number | undefined => {
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(value)) return undefined
  const [year, month, day] = value.split('-').map(Number)
  const timestamp = startOfLocalDay(year, month - 1, day)
  const parsed = new Date(timestamp)
  if (parsed.getFullYear() !== year || parsed.getMonth() !== month - 1 || parsed.getDate() !== day) return undefined
  return timestamp
}

export const isCustomDateRangeReversed = ({ startDate, endDate }: CustomDateRange): boolean => {
  const start = parseDateInput(startDate)
  const end = parseDateInput(endDate)
  return start !== undefined && end !== undefined && start > end
}

const formatDateInput = (date: Date): string => {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export const getDefaultCustomDateRange = (now: Date = new Date()): CustomDateRange => {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  return {
    startDate: formatDateInput(new Date(today.getFullYear(), today.getMonth(), today.getDate() - 29)),
    endDate: formatDateInput(today),
  }
}

export const filterEarnReportEntries = (
  entries: EarnReportEntry[],
  filter: EarnReportDateFilter,
  customRange: CustomDateRange,
  now: Date = new Date(),
): EarnReportEntry[] => {
  if (filter === 'all') return entries

  let start: number | undefined
  let endExclusive: number | undefined

  if (filter === 'last30days' || filter === 'last90days') {
    const days = filter === 'last30days' ? 30 : 90
    start = startOfLocalDay(now.getFullYear(), now.getMonth(), now.getDate() - days + 1)
    endExclusive = startOfLocalDay(now.getFullYear(), now.getMonth(), now.getDate() + 1)
  } else {
    start = customRange.startDate ? parseDateInput(customRange.startDate) : undefined
    const end = customRange.endDate ? parseDateInput(customRange.endDate) : undefined
    if (end !== undefined) {
      const endDate = new Date(end)
      endDate.setDate(endDate.getDate() + 1)
      endExclusive = endDate.getTime()
    }
  }

  if (start !== undefined && endExclusive !== undefined && start >= endExclusive) return []

  return entries.filter((entry) => {
    const timestamp = entry.timestamp.getTime()
    return (
      Number.isFinite(timestamp) &&
      (start === undefined || timestamp >= start) &&
      (endExclusive === undefined || timestamp < endExclusive)
    )
  })
}
