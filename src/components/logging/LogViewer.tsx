import { useState, useCallback, useEffect, useRef, useMemo, type ReactNode } from 'react'
import { RefreshCwIcon, DownloadIcon, ArrowDownIcon, SearchIcon, XIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { cn, delayedPromise } from '@/lib/utils'
import { InputGroup, InputGroupAddon, InputGroupInput } from '../ui/input-group'

interface LogViewerProps {
  fileName: string
  value: string
  refresh: () => Promise<void>
  enableAutoFollow?: boolean
  onToggleAutoFollow?: (enabled: boolean) => void
}

const MAX_VISIBLE_LOG_LINES = 1000

export function LogViewer({ fileName, value, refresh, enableAutoFollow = false, onToggleAutoFollow }: LogViewerProps) {
  const { t } = useTranslation()
  const logContentRef = useRef<HTMLPreElement>(null)
  const [isLoadingRefresh, setIsLoadingRefresh] = useState(false)
  const [searchValue, setSearchValue] = useState('')
  const [logScrollProgress, setLogScrollProgress] = useState(0)
  const [hasAutoScrolledInitially, setHasAutoScrolledInitially] = useState(false)
  const isScrolledToLogBottom = useMemo(() => logScrollProgress >= 0.995, [logScrollProgress])

  // Search: normalize query, split lines, filter matches, count results
  const normalizedSearchValue = useMemo(() => searchValue.trim().toLowerCase(), [searchValue])
  const allLines = useMemo(() => value.split(/\r?\n/), [value])

  const filteredLines = useMemo(() => {
    if (normalizedSearchValue.length === 0) return allLines
    return allLines.filter((line) => line.toLowerCase().includes(normalizedSearchValue))
  }, [allLines, normalizedSearchValue])

  const matchingLineCount = useMemo(() => {
    if (normalizedSearchValue.length === 0) return 0
    return filteredLines.length
  }, [filteredLines.length, normalizedSearchValue])

  // Bound DOM rendering while retaining the full input for search and download.
  const visibleLines = useMemo(() => filteredLines.slice(-MAX_VISIBLE_LOG_LINES), [filteredLines])

  const scrollToLogBottom = () => {
    logContentRef.current?.scrollTo({
      top: logContentRef.current.scrollHeight,
      behavior: 'smooth',
    })
    setLogScrollProgress(1)
  }

  const scrollToLogTop = () => {
    logContentRef.current?.scrollTo({
      top: 0,
      behavior: 'smooth',
    })
    setLogScrollProgress(0)
  }

  const logScrollHandler = (event: React.UIEvent<HTMLPreElement>) => {
    const containerHeight = event.currentTarget.clientHeight
    const scrollHeight = event.currentTarget.scrollHeight

    const scrollTop = event.currentTarget.scrollTop
    if (scrollHeight <= 0) {
      setLogScrollProgress(1)
    } else {
      setLogScrollProgress((scrollTop + containerHeight) / scrollHeight)
    }
  }

  // Scroll to top when searching, otherwise scroll to bottom on new content
  useEffect(() => {
    if (filteredLines.length === 0) return
    if (normalizedSearchValue.length > 0) {
      const timerId = setTimeout(() => scrollToLogTop(), 4)
      return () => clearTimeout(timerId)
    }
    // Always scroll to bottom on initial render so latest log lines are visible.
    if (!hasAutoScrolledInitially) {
      const timerId = setTimeout(() => {
        scrollToLogBottom()
        setHasAutoScrolledInitially(true)
      }, 4)
      return () => clearTimeout(timerId)
    }

    // When auto-follow is enabled, continue tailing when user is at the bottom.
    if (enableAutoFollow && isScrolledToLogBottom) {
      const timerId = setTimeout(() => {
        scrollToLogBottom()
      }, 4)
      return () => clearTimeout(timerId)
    }
  }, [filteredLines.length, hasAutoScrolledInitially, enableAutoFollow, isScrolledToLogBottom, normalizedSearchValue])

  const handleRefresh = useCallback(async () => {
    if (isLoadingRefresh) return

    setIsLoadingRefresh(true)

    try {
      await refresh().then(() => delayedPromise(210))
    } finally {
      setIsLoadingRefresh(false)
    }
  }, [isLoadingRefresh, refresh])

  const handleDownload = useCallback(() => {
    const blob = new Blob([value], { type: 'text/plain' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = fileName
    document.body.append(a)
    a.click()
    a.remove()
    setTimeout(() => {
      URL.revokeObjectURL(url)
    }, 0)
  }, [fileName, value])

  // Highlight search matches within a single line
  const renderHighlightedLine = useCallback(
    (line: string): ReactNode => {
      if (normalizedSearchValue.length === 0) return line
      const lineLower = line.toLowerCase()
      const queryLength = normalizedSearchValue.length

      const fragments: ReactNode[] = []
      let cursor = 0
      let nextMatchIndex = lineLower.indexOf(normalizedSearchValue, cursor)
      while (nextMatchIndex >= 0) {
        if (nextMatchIndex > cursor) {
          fragments.push(line.slice(cursor, nextMatchIndex))
        }
        const nextCursor = nextMatchIndex + queryLength
        fragments.push(
          <mark key={`${line}-${nextMatchIndex}`} className="bg-brand-warning/40 rounded px-0.5 text-current">
            {line.slice(nextMatchIndex, nextCursor)}
          </mark>,
        )
        cursor = nextCursor
        nextMatchIndex = lineLower.indexOf(normalizedSearchValue, cursor)
      }
      if (cursor < line.length) {
        fragments.push(line.slice(cursor))
      }
      return fragments
    },
    [normalizedSearchValue],
  )

  return (
    <Card className="flex flex-1 flex-col overflow-hidden pb-0">
      <CardHeader className="flex flex-col justify-center gap-4 md:flex-row md:items-center md:justify-between">
        <CardTitle className="font-mono break-all break-keep select-all">{fileName}</CardTitle>
        {/* Search + action buttons */}
        <div className="flex w-full flex-wrap items-center justify-end gap-2 sm:w-auto">
          <InputGroup className="min-w-[120px] flex-1 sm:max-w-[360px] sm:min-w-[220px]">
            <InputGroupInput
              className="text-xs sm:text-sm"
              value={searchValue}
              onChange={(event) => setSearchValue(event.target.value)}
              placeholder={t('logs.placeholder_search')}
              aria-label={t('logs.label_search')}
            />
            <InputGroupAddon align="inline-start">
              <SearchIcon />
            </InputGroupAddon>
            <InputGroupAddon align="inline-end">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => setSearchValue('')}
                title={t('global.clear')}
                aria-label={t('global.clear')}
                className={searchValue.length === 0 ? 'invisible' : undefined}
              >
                <XIcon />
              </Button>
            </InputGroupAddon>
          </InputGroup>
          {onToggleAutoFollow && (
            <div className="flex items-center gap-2 px-1">
              <Switch id="logs-auto-follow" checked={enableAutoFollow} onCheckedChange={onToggleAutoFollow} />
              <Label htmlFor="logs-auto-follow" className="cursor-pointer text-xs font-medium sm:text-sm">
                {t('logs.label_auto_follow')}
              </Label>
            </div>
          )}
          <Button
            variant="outline"
            onClick={() => void handleRefresh()}
            disabled={isLoadingRefresh}
            title={t('global.refresh')}
          >
            <RefreshCwIcon className={isLoadingRefresh ? 'motion-safe:animate-spin' : undefined} />
            <span className="hidden sm:inline">{t('global.refresh')}</span>
          </Button>
          <Button
            className="hover:[&>svg]:motion-safe:animate-bounce"
            variant="outline"
            onClick={handleDownload}
            disabled={!value || isLoadingRefresh}
            title={t('global.download')}
          >
            <DownloadIcon className="group/download" />
            <span className="hidden sm:inline">{t('global.download')}</span>
          </Button>
        </div>
      </CardHeader>
      {/* Search match count */}
      {normalizedSearchValue.length > 0 && (
        <div className="text-muted-foreground px-6 pb-2 text-xs">
          {t('logs.text_search_matches', { count: matchingLineCount, searchValue })}
        </div>
      )}
      {filteredLines.length > MAX_VISIBLE_LOG_LINES && (
        <div className="text-muted-foreground px-6 pb-2 text-xs">
          {t('logs.text_display_limit', { shown: visibleLines.length, count: filteredLines.length })}
        </div>
      )}
      <CardContent className="relative flex-1 overflow-hidden rounded-b-xl p-0">
        <pre
          onScroll={logScrollHandler}
          ref={logContentRef}
          className="bg-muted/90 absolute inset-0 overflow-auto rounded-b-xl px-2 py-2 font-mono text-sm break-words whitespace-pre-wrap"
        >
          {/* Render filtered lines with search highlights */}
          {filteredLines.length === 0 && normalizedSearchValue.length > 0
            ? ''
            : visibleLines.map((line, index) => (
                <span key={`${line}-${filteredLines.length - visibleLines.length + index}`}>
                  {renderHighlightedLine(line)}
                  {index < visibleLines.length - 1 ? '\n' : null}
                </span>
              ))}
        </pre>
        <Button
          className={cn('absolute top-2 right-2 size-12', {
            'opacity-25 hover:opacity-50': !isScrolledToLogBottom,
            hidden: isScrolledToLogBottom,
          })}
          variant={isScrolledToLogBottom ? 'ghost' : 'default'}
          disabled={isScrolledToLogBottom}
          size="icon"
          onClick={scrollToLogBottom}
          title={t('logs.button_scroll_to_bottom')}
          aria-label={t('logs.button_scroll_to_bottom')}
        >
          <ArrowDownIcon />
        </Button>
      </CardContent>
    </Card>
  )
}
