import type { ReactNode } from 'react'
import type { SortDirection } from '@tanstack/react-table'
import { SortIcon } from '@/components/ui/jam/SortIcon'
import { TableHead } from '@/components/ui/table'
import { cn } from '@/lib/utils'

const ARIA_SORT = { asc: 'ascending', desc: 'descending' } as const

interface WalletTableHeadProps {
  column: {
    columnDef: { meta?: { align?: string; numeric?: boolean; alphabetic?: boolean } }
    getCanSort: () => boolean
    getIsSorted: () => SortDirection | false
    toggleSorting: () => void
  }
  hasSorting: boolean
  children: ReactNode
}

export const WalletTableHead = ({ column, hasSorting, children }: WalletTableHeadProps) => {
  const canSort = column.getCanSort()
  const direction = column.getIsSorted()
  const align = column.columnDef.meta?.align
  const className = cn('flex items-center gap-2', {
    'justify-center': align === 'center',
    'justify-end': align === 'right',
    'font-bold': direction,
    'text-muted-foreground': hasSorting && !direction,
  })

  return (
    <TableHead className={canSort ? 'p-0' : undefined} aria-sort={direction ? ARIA_SORT[direction] : undefined}>
      {canSort ? (
        <button
          type="button"
          className={cn(
            className,
            'focus-visible:ring-ring/50 h-full w-full cursor-pointer rounded-sm px-2 outline-none select-none focus-visible:ring-[3px] focus-visible:ring-inset',
          )}
          onClick={() => column.toggleSorting()}
        >
          {children}
          <SortIcon className="size-4" column={column} />
        </button>
      ) : (
        <div className={className}>{children}</div>
      )}
    </TableHead>
  )
}
