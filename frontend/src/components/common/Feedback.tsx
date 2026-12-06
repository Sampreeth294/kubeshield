import { AlertOctagon, Inbox, PlugZap, RefreshCw } from 'lucide-react'
import type { ReactNode } from 'react'
import { cn } from '@/utils/format'
import { Button } from './Button'

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('skeleton', !/\bh-/.test(className ?? '') && 'h-4', !/\bw-/.test(className ?? '') && 'w-full', className)} />
}

export function SkeletonRows({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-3">
      {Array.from({ length: rows }).map((_, i) => <Skeleton key={i} className={cn('h-9', i % 2 ? 'w-11/12' : 'w-full')} />)}
    </div>
  )
}

export function EmptyState({ title, message, action, icon }: { title: string; message?: ReactNode; action?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-10 text-center">
      <div className="rounded-2xl bg-ink-800 p-3 text-ink-400">{icon ?? <Inbox className="h-6 w-6" />}</div>
      <p className="text-sm font-medium text-ink-200">{title}</p>
      {message && <p className="max-w-md text-xs text-ink-400">{message}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  )
}

/** Shows the ACTUAL backend error. 503 responses mean an integration is not configured. */
export function ErrorState({ error, status, onRetry }: { error: string; status?: number; onRetry?: () => void }) {
  const notConfigured = status === 503
  return (
    <div className={cn('flex items-start gap-3 rounded-xl border p-4 text-sm',
      notConfigured ? 'border-amber-500/30 bg-amber-500/5 text-amber-200' : 'border-red-500/30 bg-red-500/5 text-red-200')}>
      {notConfigured ? <PlugZap className="mt-0.5 h-5 w-5 shrink-0" /> : <AlertOctagon className="mt-0.5 h-5 w-5 shrink-0" />}
      <div className="min-w-0 flex-1">
        <p className="font-medium">{notConfigured ? 'Integration not configured' : 'Operation failed'}</p>
        <p className="mt-0.5 break-words text-xs opacity-80">{error}</p>
      </div>
      {onRetry && <Button size="sm" variant="ghost" icon={<RefreshCw className="h-3.5 w-3.5" />} onClick={onRetry}>Retry</Button>}
    </div>
  )
}

export function NotConfigured({ title = 'Integration not configured', children }: { title?: string; children?: ReactNode }) {
  return (
    <div className="flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 text-sm text-amber-100">
      <PlugZap className="mt-0.5 h-5 w-5 shrink-0 text-amber-300" />
      <div className="space-y-1"><p className="font-medium">{title}</p><div className="text-xs text-amber-100/80">{children}</div></div>
    </div>
  )
}
