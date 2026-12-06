import { ArrowDown, ArrowUp, ChevronsUpDown, Search } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { cn } from '@/utils/format'
import { EmptyState } from '../common/Feedback'
import { Pagination } from './Pagination'

export interface Column<T> {
  key: string
  header: string
  render?: (row: T) => ReactNode
  sortValue?: (row: T) => string | number
  className?: string
}

interface Props<T> {
  rows: T[]
  columns: Column<T>[]
  searchKeys?: ((row: T) => string)[]
  pageSize?: number
  onRowClick?: (row: T) => void
  empty?: ReactNode
  toolbar?: ReactNode
  rowKey: (row: T) => string
}

/** Client-side searchable, sortable, paginated, horizontally-scrollable table. */
export function DataTable<T>({ rows, columns, searchKeys, pageSize = 10, onRowClick, empty, toolbar, rowKey }: Props<T>) {
  const [q, setQ] = useState('')
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 } | null>(null)
  const [page, setPage] = useState(1)

  const filtered = useMemo(() => {
    let r = rows
    if (q && searchKeys) {
      const needle = q.toLowerCase()
      r = r.filter((row) => searchKeys.some((k) => k(row).toLowerCase().includes(needle)))
    }
    if (sort) {
      const col = columns.find((c) => c.key === sort.key)
      if (col?.sortValue) r = [...r].sort((a, b) => (col.sortValue!(a) > col.sortValue!(b) ? 1 : -1) * sort.dir)
    }
    return r
  }, [rows, q, sort, columns, searchKeys])

  const pages = Math.max(1, Math.ceil(filtered.length / pageSize))
  const current = filtered.slice((Math.min(page, pages) - 1) * pageSize, Math.min(page, pages) * pageSize)

  return (
    <div className="space-y-3">
      {(searchKeys || toolbar) && (
        <div className="flex flex-wrap items-center gap-2">
          {searchKeys && (
            <div className="relative min-w-[14rem] flex-1">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
              <input className="input pl-9" placeholder="Search…" value={q} onChange={(e) => { setQ(e.target.value); setPage(1) }} />
            </div>
          )}
          {toolbar}
        </div>
      )}
      <div className="overflow-x-auto rounded-xl border border-ink-700/70">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="bg-ink-900/80 text-[11px] uppercase tracking-wider text-ink-400">
            <tr>
              {columns.map((c) => (
                <th key={c.key} className={cn('px-3 py-2.5 font-medium', c.className)}>
                  {c.sortValue ? (
                    <button className="inline-flex items-center gap-1 hover:text-ink-100"
                      onClick={() => setSort((s) => (s?.key === c.key ? { key: c.key, dir: (s.dir * -1) as 1 | -1 } : { key: c.key, dir: 1 }))}>
                      {c.header}
                      {sort?.key === c.key ? (sort.dir === 1 ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />) : <ChevronsUpDown className="h-3 w-3 opacity-40" />}
                    </button>
                  ) : c.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-ink-800">
            {current.map((row) => (
              <tr key={rowKey(row)} onClick={onRowClick ? () => onRowClick(row) : undefined}
                className={cn('transition-colors hover:bg-ink-800/50', onRowClick && 'cursor-pointer')}>
                {columns.map((c) => <td key={c.key} className={cn('px-3 py-2.5 align-top', c.className)}>{c.render ? c.render(row) : String((row as Record<string, unknown>)[c.key] ?? '—')}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
        {current.length === 0 && (empty ?? <EmptyState title={q ? 'No matching rows' : 'Nothing to show yet'} />)}
      </div>
      {pages > 1 && <Pagination page={Math.min(page, pages)} pages={pages} total={filtered.length} onChange={setPage} />}
    </div>
  )
}
