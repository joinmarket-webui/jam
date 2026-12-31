import { useCallback, useEffect, useId, useMemo, useState } from 'react'
import {
  createColumnHelper,
  flexRender,
  useTable,
  type PaginationState,
  type SortingState,
} from '@tanstack/react-table'
import { DownloadIcon, PlusIcon, RefreshCwIcon, SearchIcon, XIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { DevBadge } from '@/components/dev/DevBadge'
import { earnReportToCsv } from '@/components/earn/report/hooks/earnReportParser'
import { useQueryYieldgenReport, type EarnReportEntry } from '@/components/earn/report/hooks/useQueryYieldgenReport'
import { Alert, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group'
import { Balance } from '@/components/ui/jam/Balance'
import { SortIcon } from '@/components/ui/jam/SortIcon'
import { TablePagination } from '@/components/ui/jam/TablePagination'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Spinner } from '@/components/ui/spinner'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { isValidDate, startOfDayDaysAgo } from '@/lib/dateUtils'
import { cn, pseudoRandomFloat, pseudoRandomInteger } from '@/lib/utils'
import { useDeveloperMode } from '@/store/jamSettingsStore'
import type { AmountSats, Milliseconds } from '@/types/global'
import { EarnReportChart } from './EarnReportChart'
import { earnReportTableFeatures } from './EarnReportContent.schema'
import {
  filterEarnReportEntries,
  getDefaultCustomDateRange,
  isCustomDateRangeReversed,
  type EarnReportDateFilter,
} from './dateRange'

const sumEarned = (entries: EarnReportEntry[], since?: Date): AmountSats => {
  return entries
    .filter((entry) => since === undefined || entry.timestamp >= since)
    .reduce((sum, entry) => sum + (entry.earnedAmount ?? 0), 0)
}

const generateDemoEntry = () => {
  const daysAgo = pseudoRandomInteger(0, 180)
  const cjTotalAmount = pseudoRandomInteger(50_000, 1_000_000_000)
  return {
    timestamp: new Date(Date.now() - pseudoRandomInteger(0, daysAgo * MILLISECONDS_IN_A_DAY)),
    cjTotalAmount,
    inputCount: pseudoRandomInteger(1, 8),
    earnedAmount: pseudoRandomInteger(100, 5_000),
    inputAmount: Math.floor(cjTotalAmount * pseudoRandomFloat(0.1, 0.9)),
    confirmationDuration: pseudoRandomInteger(1, 180),
    fee: 0,
    notes: null,
  }
}

const MILLISECONDS_IN_A_DAY: Milliseconds = 24 * 60 * 60 * 1_000

const ITEMS_PER_PAGE = 25

// `aria-sort` belongs only on the column the table is sorted by
const ARIA_SORT = { asc: 'ascending', desc: 'descending' } as const

const columnHelper = createColumnHelper<typeof earnReportTableFeatures, EarnReportEntry>()

interface EarnReportContentProps {
  className?: string
  enabled: boolean
}

export const EarnReportContent = ({ className, enabled }: EarnReportContentProps) => {
  const { t } = useTranslation()
  const { data: entries, error, isLoading, refetch, isRefetching } = useQueryYieldgenReport({ enabled })
  const { enabled: isDeveloperMode } = useDeveloperMode()
  const [now] = useState(() => Date.now())
  const dateFilterId = useId()
  const startDateId = useId()
  const endDateId = useId()

  const [demoEntries, setDemoEntries] = useState<EarnReportEntry[]>([])
  const [sorting, setSorting] = useState<SortingState>([{ id: 'timestamp', desc: true }])
  const [globalFilter, setGlobalFilter] = useState('')
  const [dateFilter, setDateFilter] = useState<EarnReportDateFilter>('all')
  const [customDateRange, setCustomDateRange] = useState(() => getDefaultCustomDateRange(new Date(now)))
  const [isShowAll, setIsShowAll] = useState(false)
  const [pagination, setPagination] = useState<PaginationState>({ pageIndex: 0, pageSize: ITEMS_PER_PAGE })
  const hasReversedCustomDateRange = dateFilter === 'custom' && isCustomDateRangeReversed(customDateRange)

  const addDemoEntry = useCallback(() => {
    setDemoEntries((previous) => [...previous, generateDemoEntry()])
  }, [])

  const allEntries = useMemo(() => [...(entries ?? []), ...demoEntries], [entries, demoEntries])
  const dateFilteredEntries = useMemo(
    () => filterEarnReportEntries(allEntries, dateFilter, customDateRange, new Date(now)),
    [allEntries, dateFilter, customDateRange, now],
  )

  const columns = useMemo(
    () =>
      columnHelper.columns([
        columnHelper.accessor('timestamp', {
          header: () => t('earn.report.heading_timestamp'),
          sortFn: (a, b) => {
            const timeA = isValidDate(a.original.timestamp) ? a.original.timestamp.getTime() : 0
            const timeB = isValidDate(b.original.timestamp) ? b.original.timestamp.getTime() : 0
            return timeA - timeB
          },
          cell: (info) => {
            const ts = info.getValue()
            if (!isValidDate(ts)) return <span>-</span>
            return <span title={ts.toISOString()}>{ts.toLocaleString()}</span>
          },
        }),
        columnHelper.accessor('earnedAmount', {
          header: () => t('earn.report.heading_earned'),
          cell: (info) => (info.getValue() != null ? <Balance valueString={String(info.getValue())} /> : undefined),
          meta: { align: 'right', numeric: true },
        }),
        columnHelper.accessor('cjTotalAmount', {
          header: () => t('earn.report.heading_cj_amount'),
          cell: (info) => (info.getValue() != null ? <Balance valueString={String(info.getValue())} /> : undefined),
          meta: { align: 'right', numeric: true },
        }),
        columnHelper.accessor('inputCount', {
          header: () => t('earn.report.heading_input_count'),
          cell: (info) => <span>{info.getValue()}</span>,
          meta: { align: 'right', numeric: true },
        }),
        columnHelper.accessor('inputAmount', {
          header: () => t('earn.report.heading_input_value'),
          cell: (info) => (info.getValue() != null ? <Balance valueString={String(info.getValue())} /> : undefined),
          meta: { align: 'right', numeric: true },
        }),
        columnHelper.accessor('notes', {
          header: () => t('earn.report.heading_notes'),
          enableSorting: false,
          cell: (info) => (
            <span className="text-muted-foreground max-w-[200px] truncate text-xs">{info.getValue()}</span>
          ),
        }),
      ]),
    [t],
  )

  const { setPageSize, getSortedRowModel, ...table } = useTable({
    features: earnReportTableFeatures,
    data: dateFilteredEntries,
    columns,
    state: {
      globalFilter,
      sorting,
      pagination,
    },
    onSortingChange: setSorting,
    onGlobalFilterChange: setGlobalFilter,
    onPaginationChange: setPagination,
    autoResetPageIndex: true,
  })

  useEffect(() => {
    if (isShowAll) {
      setPageSize(dateFilteredEntries.length || 1)
    }
  }, [setPageSize, isShowAll, dateFilteredEntries.length])

  const downloadCsv = useCallback(() => {
    const value = earnReportToCsv(getSortedRowModel().rows.map((row) => row.original))
    const blob = new Blob([value], { type: 'text/csv' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `earn-report-${new Date().toISOString().slice(0, 10)}.csv`
    anchor.click()
    setTimeout(() => {
      URL.revokeObjectURL(url)
    }, 0)
  }, [getSortedRowModel])

  const earnedTotal = useMemo(() => sumEarned(dateFilteredEntries), [dateFilteredEntries])
  const earned90Days = useMemo(() => sumEarned(allEntries, startOfDayDaysAgo(89, now)), [allEntries, now])
  const earned30Days = useMemo(() => sumEarned(allEntries, startOfDayDaysAgo(29, now)), [allEntries, now])
  const earned24Hours = useMemo(() => sumEarned(allEntries, new Date(now - MILLISECONDS_IN_A_DAY)), [allEntries, now])

  const clearFilters = useCallback(() => {
    setDateFilter('all')
    setGlobalFilter('')
  }, [])

  const setStartDate = (startDate: string) => {
    setCustomDateRange((current) => ({ ...current, startDate }))
  }

  const setEndDate = (endDate: string) => {
    setCustomDateRange((current) => ({ ...current, endDate }))
  }

  const hasNoFilteredResults =
    !hasReversedCustomDateRange && (dateFilteredEntries.length === 0 || table.getFilteredRowModel().rows.length === 0)

  return (
    <div className={cn('mx-auto min-w-0 flex-1 space-y-3', className)}>
      {error && (
        <Alert variant="destructive">
          <AlertTitle>{t('earn.report.error_loading')}</AlertTitle>
        </Alert>
      )}
      {isLoading ? (
        <div className="flex flex-1 items-center justify-center">
          <Spinner />
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col gap-4">
          {/* Stats row */}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {(
              [
                { label: t('earn.report.stats.earned_total'), value: earnedTotal },
                { label: t('earn.report.stats.earned_90days'), value: earned90Days },
                { label: t('earn.report.stats.earned_30days'), value: earned30Days },
                { label: t('earn.report.stats.earned_24hours'), value: earned24Hours },
              ] as const
            ).map((stat) => (
              <Card key={stat.label} className="py-4">
                <CardContent className="text-center">
                  <div className="text-muted-foreground text-xs">{stat.label}</div>
                  <div className="mt-1 text-sm font-semibold sm:text-lg md:text-xl">
                    <Balance valueString={String(stat.value)} />
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>

          {/* Daily earnings chart */}
          <EarnReportChart entries={dateFilteredEntries} />

          {/* Toolbar: search + refresh */}
          <div className="flex w-full flex-col items-start justify-center gap-2 md:flex-row md:items-center md:justify-between">
            <div className="min-w-0">
              <p className="text-muted-foreground text-sm">
                {globalFilter.length === 0 && dateFilter === 'all'
                  ? t('earn.report.text_report_summary', { count: allEntries.length })
                  : t('earn.report.text_report_summary_filtered', { count: table.getFilteredRowModel().rows.length })}
              </p>
            </div>
            <div className="flex w-full flex-wrap items-end gap-2 md:w-auto">
              <div className="flex min-w-40 flex-1 flex-col gap-1 text-xs sm:flex-none">
                <Label htmlFor={dateFilterId} className="text-muted-foreground text-xs font-normal">
                  {t('earn.report.date_filter.label')}
                </Label>
                <Select value={dateFilter} onValueChange={(value) => setDateFilter(value as EarnReportDateFilter)}>
                  <SelectTrigger id={dateFilterId}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{t('earn.report.date_filter.all_time')}</SelectItem>
                    <SelectItem value="last30days">{t('earn.report.date_filter.last_30_days')}</SelectItem>
                    <SelectItem value="last90days">{t('earn.report.date_filter.last_90_days')}</SelectItem>
                    <SelectItem value="custom">{t('earn.report.date_filter.custom')}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {dateFilter === 'custom' ? (
                <>
                  <div className="flex flex-1 flex-col gap-1 text-xs sm:flex-none">
                    <Label htmlFor={startDateId} className="text-muted-foreground text-xs font-normal">
                      {t('earn.report.date_filter.start_date')}
                    </Label>
                    <Input
                      id={startDateId}
                      type="date"
                      value={customDateRange.startDate}
                      max={customDateRange.endDate}
                      onChange={(event) => setStartDate(event.target.value)}
                    />
                  </div>
                  <div className="flex flex-1 flex-col gap-1 text-xs sm:flex-none">
                    <Label htmlFor={endDateId} className="text-muted-foreground text-xs font-normal">
                      {t('earn.report.date_filter.end_date')}
                    </Label>
                    <Input
                      id={endDateId}
                      type="date"
                      value={customDateRange.endDate}
                      min={customDateRange.startDate}
                      aria-invalid={hasReversedCustomDateRange}
                      aria-describedby={hasReversedCustomDateRange ? `${endDateId}-error` : undefined}
                      onChange={(event) => setEndDate(event.target.value)}
                    />
                  </div>
                  {hasReversedCustomDateRange && (
                    <p id={`${endDateId}-error`} className="text-destructive w-full text-xs" role="alert">
                      {t('earn.report.date_filter.invalid_range')}
                    </p>
                  )}
                </>
              ) : null}
            </div>
            <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
              <InputGroup className="min-w-[120px] flex-1 sm:max-w-[360px] sm:min-w-[220px]">
                <InputGroupInput
                  className="text-xs sm:text-sm"
                  value={globalFilter}
                  onChange={(event) => table.setGlobalFilter(event.target.value)}
                  placeholder={t('earn.report.placeholder_search')}
                />
                <InputGroupAddon align="inline-start">
                  <SearchIcon />
                </InputGroupAddon>
                <InputGroupAddon align="inline-end">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => table.setGlobalFilter('')}
                    title={t('global.clear')}
                    aria-label={t('global.clear')}
                    className={globalFilter.length === 0 ? 'invisible' : undefined}
                  >
                    <XIcon />
                  </Button>
                </InputGroupAddon>
              </InputGroup>

              <Button
                variant="outline"
                onClick={() => void refetch()}
                disabled={!enabled || isRefetching}
                title={t('global.refresh')}
              >
                <RefreshCwIcon className={isRefetching ? 'motion-safe:animate-spin' : undefined} />
                <span className="hidden sm:inline">{t('global.refresh')}</span>
              </Button>
              <Button
                className="hover:[&>svg]:motion-safe:animate-bounce"
                variant="outline"
                onClick={downloadCsv}
                disabled={!enabled || dateFilteredEntries.length === 0}
              >
                <DownloadIcon className="group/download" />
                <span className="hidden sm:inline">{t('global.download')}</span>
              </Button>

              {isDeveloperMode ? (
                <Button className="min-w-0 shrink overflow-hidden" variant="outline" onClick={addDemoEntry}>
                  <PlusIcon />
                  <span className="hidden sm:inline">Add Demo Entry</span>
                  <DevBadge className="shrink-0" />
                </Button>
              ) : undefined}
            </div>
          </div>

          {/* Table or empty state */}
          {allEntries.length === 0 ? (
            !error && (
              <div className="space-y-2">
                <Alert variant="default">
                  <AlertTitle>{t('earn.alert_empty_report')}</AlertTitle>
                </Alert>
              </div>
            )
          ) : hasNoFilteredResults ? (
            <Alert variant="default" className="flex flex-wrap items-center justify-between gap-2">
              <AlertTitle>{t('earn.report.date_filter.no_results')}</AlertTitle>
              <Button type="button" variant="outline" size="sm" onClick={clearFilters}>
                {t('earn.report.date_filter.clear_filters')}
              </Button>
            </Alert>
          ) : hasReversedCustomDateRange ? null : (
            <div className="flex flex-1 flex-col gap-2 overflow-hidden rounded-lg border shadow-lg">
              <div className="flex-1 overflow-auto">
                <Table>
                  <TableHeader>
                    {table.getHeaderGroups().map((headerGroup) => (
                      <TableRow key={headerGroup.id}>
                        {headerGroup.headers.map((header) => {
                          const canSort = header.column.getCanSort()
                          const sortDirection = header.column.getIsSorted()
                          const meta = header.column.columnDef.meta as { align?: string } | undefined
                          const alignRight = meta?.align === 'right'
                          const headerClassName = `flex items-center gap-2 ${alignRight ? 'justify-end' : ''} ${sortDirection ? 'font-bold' : ''} ${table.state.sorting.length > 0 && !sortDirection ? 'text-muted-foreground' : ''}`
                          const headerContent = flexRender(header.column.columnDef.header, header.getContext())
                          return (
                            <TableHead key={header.id} aria-sort={sortDirection ? ARIA_SORT[sortDirection] : undefined}>
                              {canSort ? (
                                // a native button can be focused and pressed with Enter or Space
                                <button
                                  type="button"
                                  className={`${headerClassName} focus-visible:ring-ring/50 w-full cursor-pointer rounded-sm outline-none select-none focus-visible:ring-[3px]`}
                                  onClick={() => header.column.toggleSorting()}
                                >
                                  {headerContent}
                                  <SortIcon className="size-4" column={header.column} />
                                </button>
                              ) : (
                                <div className={headerClassName}>{headerContent}</div>
                              )}
                            </TableHead>
                          )
                        })}
                      </TableRow>
                    ))}
                  </TableHeader>
                  <TableBody>
                    {table.getRowModel().rows.map((row) => (
                      <TableRow key={row.id}>
                        {row.getVisibleCells().map((cell) => {
                          const meta = cell.column.columnDef.meta as { align?: string } | undefined
                          const alignRight = meta?.align === 'right'
                          return (
                            <TableCell key={cell.id} className={alignRight ? 'text-right' : ''}>
                              {flexRender(cell.column.columnDef.cell, cell.getContext())}
                            </TableCell>
                          )
                        })}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              <TablePagination
                currentPage={table.state.pagination.pageIndex + 1}
                totalPages={table.getPageCount()}
                itemsPerPage={isShowAll ? -1 : pagination.pageSize}
                totalItems={table.getFilteredRowModel().rows.length}
                onPageChange={(page) => table.setPageIndex(page - 1)}
                onItemsPerPageChange={(newItemsPerPage) => {
                  if (newItemsPerPage === -1) {
                    setIsShowAll(true)
                    setPageSize(dateFilteredEntries.length || 1)
                  } else {
                    setIsShowAll(false)
                    setPageSize(newItemsPerPage)
                  }
                  table.setPageIndex(0)
                }}
              />
            </div>
          )}
        </div>
      )}
    </div>
  )
}
