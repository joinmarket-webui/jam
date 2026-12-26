import type { HistoryEntry } from '@/hooks/useQueryWalletHistory'
import { parseTimestamp } from '@/lib/dateUtils'

/**
 * The amount transferred by a history entry.
 *
 * `cj_amount` is only set for coinjoins (maker/taker). Direct sends and
 * deposits only carry their amount in `amount`.
 */
export const historyEntryAmount = (entry: HistoryEntry): number | undefined => entry.cj_amount ?? entry.amount

export type HistoryEntryStatus = 'success' | 'pending' | 'timed_out' | 'failed'

// failure reasons of rows that are still in progress (see jmwallet `history.py`)
const PENDING_FAILURE_REASONS = new Set(['Awaiting transaction', 'awaiting broadcast', 'Pending confirmation'])
const TIMED_OUT_FAILURE_REASON_PREFIX = 'Monitoring timed out:'

/**
 * The status of a history entry.
 *
 * Unsuccessful entries are not only failed attempts: rows of coinjoins and
 * sends that are still in progress are also stored with `success: false`.
 */
export const historyEntryStatus = (entry: HistoryEntry): HistoryEntryStatus => {
  if (entry.success !== false) return 'success'
  const reason = entry.failure_reason ?? ''
  if (!entry.confirmations && PENDING_FAILURE_REASONS.has(reason)) return 'pending'
  if (reason.startsWith(TIMED_OUT_FAILURE_REASON_PREFIX)) return 'timed_out'
  return 'failed'
}

const formatCsvTimestamp = (value: string): string => {
  const date = parseTimestamp(value)
  return date ? date.toISOString() : value
}

const formatCsvField = (value: string | number | null | undefined): string => {
  if (value === null || value === undefined) return ''
  const stringValue = String(value)
  if (
    stringValue.includes(',') ||
    stringValue.includes('"') ||
    stringValue.includes('\n') ||
    stringValue.includes('\r')
  ) {
    return `"${stringValue.replaceAll('"', '""')}"`
  }
  return stringValue
}

export const txHistoryToCsv = (entries: HistoryEntry[]): string => {
  const header = 'timestamp,txid,role,amount,net_fee,confirmations,status'
  const rows = entries.map((entry) =>
    [
      formatCsvField(formatCsvTimestamp(entry.timestamp)),
      formatCsvField(entry.txid),
      formatCsvField(entry.role),
      formatCsvField(historyEntryAmount(entry)),
      formatCsvField(entry.net_fee),
      formatCsvField(entry.confirmations),
      formatCsvField(historyEntryStatus(entry)),
    ].join(','),
  )
  return [header, ...rows].join('\n')
}
