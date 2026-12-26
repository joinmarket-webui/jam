import { useCallback, useMemo, useState } from 'react'
import { AlertTriangleIcon, DownloadIcon, ListIcon, PlusIcon, RefreshCwIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { DevBadge } from '@/components/dev/DevBadge'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import { useJamWalletInfoContext } from '@/context/JamWalletInfoContext'
import { useFetchFullWalletHistory, useQueryWalletHistory, type HistoryEntry } from '@/hooks/useQueryWalletHistory'
import { cn, type WalletFileName } from '@/lib/utils'
import { useDeveloperMode } from '@/store/jamSettingsStore'
import { TxHistoryTable } from './TxHistoryTable'
import { txHistoryToCsv } from './txHistoryUtils'

interface TxHistoryContentProps {
  walletFileName: WalletFileName
  className?: string
  initialLimit?: number
  compact?: boolean
  enabled?: boolean
  onViewAll?: () => void
}

const useSafeUtxosHashHex = () => {
  try {
    const context = useJamWalletInfoContext()
    return context?.utxosHashHex
  } catch {
    return undefined
  }
}

export const TxHistoryContent = ({
  walletFileName,
  className,
  initialLimit = 10,
  compact = false,
  enabled = true,
  onViewAll,
}: TxHistoryContentProps) => {
  const { t } = useTranslation()
  const [limit, setLimit] = useState(initialLimit)
  const { enabled: isDeveloperMode } = useDeveloperMode()
  const [demoEntries, setDemoEntries] = useState<HistoryEntry[]>([])
  const [isExporting, setIsExporting] = useState(false)
  const utxosHashHex = useSafeUtxosHashHex()

  const {
    history,
    queryResult: {
      isFetching: historyIsFetching,
      isLoading: historyIsLoading,
      isPlaceholderData: historyIsPlaceholderData,
      error: historyError,
      refetch: historyRefetch,
    },
  } = useQueryWalletHistory({
    walletFileName,
    limit,
    enabled,
    utxosHashHex,
  })

  const combinedHistory = useMemo(() => [...demoEntries, ...history], [demoEntries, history])
  const fetchFullHistory = useFetchFullWalletHistory(walletFileName)

  const downloadCsv = useCallback(async () => {
    if (combinedHistory.length === 0) return

    // export the complete history, not just the rows currently loaded for display
    setIsExporting(true)
    let fullHistory: HistoryEntry[]
    try {
      fullHistory = await fetchFullHistory()
    } catch {
      toast.error(t('tx_history.error_loading'))
      return
    } finally {
      setIsExporting(false)
    }

    const cleanWalletName = walletFileName.replace(/\.jmdat$/i, '')
    const dateString = new Date().toISOString().slice(0, 10)
    const downloadFilename = cleanWalletName
      ? `tx-history-${cleanWalletName}-${dateString}.csv`
      : `tx-history-${dateString}.csv`

    const csvContent = txHistoryToCsv([...demoEntries, ...fullHistory])
    const blob = new Blob([csvContent], { type: 'text/csv' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = downloadFilename
    anchor.click()
    setTimeout(() => {
      URL.revokeObjectURL(url)
    }, 0)
  }, [combinedHistory.length, demoEntries, fetchFullHistory, t, walletFileName])

  return (
    <section className={cn('flex flex-col gap-3', className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-muted-foreground text-sm font-light tracking-wide">{t('tx_history.section_title')}</h2>
        <div className="flex flex-wrap items-center gap-2">
          {isDeveloperMode && (
            <Button
              type="button"
              className="min-w-0 shrink overflow-hidden"
              variant="outline"
              onClick={() => {
                const demoEntry: HistoryEntry = {
                  timestamp: new Date().toISOString(),
                  txid: `demo_${Date.now()}`,
                  role: 'send',
                  amount: 100_000,
                  net_fee: -500,
                  confirmations: 6,
                }
                setDemoEntries((previous) => [demoEntry, ...previous])
              }}
              disabled={historyIsFetching}
            >
              <PlusIcon />
              <span className="hidden sm:inline">Add Demo Entry</span>
              <DevBadge className="shrink-0" />
            </Button>
          )}

          <Button
            type="button"
            variant="outline"
            onClick={() => void historyRefetch()}
            disabled={historyIsFetching}
            title={t('global.refresh')}
          >
            <RefreshCwIcon className={historyIsFetching ? 'motion-safe:animate-spin' : undefined} />
            <span className="hidden sm:inline">{t('global.refresh')}</span>
          </Button>

          <Button
            type="button"
            className="hover:[&>svg]:motion-safe:animate-bounce"
            variant="outline"
            onClick={() => void downloadCsv()}
            disabled={historyIsLoading || isExporting || combinedHistory.length === 0}
            title={t('global.download')}
          >
            <DownloadIcon className="group/download" />
            <span className="hidden sm:inline">{t('global.download')}</span>
          </Button>

          {compact && onViewAll ? (
            <Button type="button" variant="outline" onClick={onViewAll} title={t('tx_history.button_view_all')}>
              <ListIcon />
              <span className="hidden sm:inline">{t('tx_history.button_view_all')}</span>
            </Button>
          ) : null}
        </div>
      </div>

      {historyIsLoading ? (
        <div className="flex min-h-32 items-center justify-center gap-2">
          <Spinner className="motion-reduce:hidden" />
          {t('global.loading')}
        </div>
      ) : historyError ? (
        <Alert variant="destructive">
          <AlertTriangleIcon />
          <AlertDescription>{t('tx_history.error_loading')}</AlertDescription>
        </Alert>
      ) : (
        <TxHistoryTable history={compact ? combinedHistory.slice(0, 5) : combinedHistory} compact={compact} />
      )}

      {/* keep the button (with its spinner) while the next page loads: the previous, shorter page is still shown */}
      {!compact && (combinedHistory.length >= limit || historyIsPlaceholderData) ? (
        <div className="flex justify-center">
          <Button
            type="button"
            variant="outline"
            onClick={() => setLimit((current) => current + 10)}
            disabled={historyIsFetching}
          >
            {historyIsFetching ? <Spinner /> : undefined}
            {t('tx_history.button_load_more')}
          </Button>
        </div>
      ) : null}
    </section>
  )
}
