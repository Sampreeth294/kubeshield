import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Button } from '../common/Button'

export function Pagination({ page, pages, total, onChange }: { page: number; pages: number; total: number; onChange: (p: number) => void }) {
  return (
    <div className="flex items-center justify-between text-xs text-ink-400">
      <span>{total} result{total === 1 ? '' : 's'} · page {page} of {pages}</span>
      <div className="flex gap-1">
        <Button size="sm" variant="ghost" disabled={page <= 1} onClick={() => onChange(page - 1)} icon={<ChevronLeft className="h-3.5 w-3.5" />}>Prev</Button>
        <Button size="sm" variant="ghost" disabled={page >= pages} onClick={() => onChange(page + 1)}>Next<ChevronRight className="h-3.5 w-3.5" /></Button>
      </div>
    </div>
  )
}
