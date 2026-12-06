import { CheckCircle2, CircleDashed, Loader2, MinusCircle, RefreshCw, XCircle } from 'lucide-react'
import { useMemo, type ReactNode } from 'react'
import type { JobLine } from '@/types'
import { cn } from '@/utils/format'

interface ParsedTask { play: string; name: string; status: string }

/** Parses live Ansible output into a task list (same rules as the backend parser). */
export function parseTasks(lines: JobLine[]): ParsedTask[] {
  const tasks: ParsedTask[] = []
  let play = ''
  const rank: Record<string, number> = { running: 0, skipping: 1, included: 1, ok: 2, changed: 3, failed: 4, unreachable: 4 }
  for (const { line } of lines) {
    let m
    if ((m = line.match(/^PLAY \[(.+?)\]/))) play = m[1]
    else if ((m = line.match(/^(?:TASK|RUNNING HANDLER) \[(.+?)\]/))) tasks.push({ play, name: m[1], status: 'running' })
    else if ((m = line.match(/^(ok|changed|failed|fatal|skipping|unreachable|included): \[/)) && tasks.length) {
      const s = m[1] === 'fatal' ? 'failed' : m[1]
      const t = tasks[tasks.length - 1]
      if ((rank[s] ?? 0) >= (rank[t.status] ?? 0)) t.status = s
    } else if (line.includes('...ignoring') && tasks.length) tasks[tasks.length - 1].status = 'ignored'
  }
  return tasks
}

const ICON: Record<string, ReactNode> = {
  ok: <CheckCircle2 className="h-4 w-4 text-emerald-400" />, changed: <RefreshCw className="h-4 w-4 text-amber-300" />,
  failed: <XCircle className="h-4 w-4 text-red-400" />, unreachable: <XCircle className="h-4 w-4 text-red-400" />,
  skipping: <MinusCircle className="h-4 w-4 text-ink-500" />, ignored: <MinusCircle className="h-4 w-4 text-amber-500" />,
  included: <CircleDashed className="h-4 w-4 text-ink-400" />, running: <Loader2 className="h-4 w-4 animate-spin text-accent-400" />,
}

export function TaskTimeline({ lines, finished }: { lines: JobLine[]; finished: boolean }) {
  const tasks = useMemo(() => parseTasks(lines), [lines])
  const counts = tasks.reduce<Record<string, number>>((a, t) => ({ ...a, [t.status]: (a[t.status] ?? 0) + 1 }), {})
  if (!tasks.length) return <p className="text-sm text-ink-400">Tasks appear here as Ansible runs them.</p>
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-3 text-xs">
        <span className="text-emerald-300">ok {counts.ok ?? 0}</span><span className="text-amber-300">changed {counts.changed ?? 0}</span>
        <span className="text-red-300">failed {(counts.failed ?? 0) + (counts.unreachable ?? 0)}</span><span className="text-ink-400">skipped {counts.skipping ?? 0}</span>
      </div>
      <ol className="max-h-[26rem] space-y-1 overflow-y-auto pr-1">
        {tasks.map((t, i) => {
          const status = t.status === 'running' && (finished || i < tasks.length - 1) ? 'included' : t.status
          return (
            <li key={i} className={cn('flex items-start gap-2 rounded-lg px-2 py-1.5 text-xs', status === 'failed' && 'bg-red-500/10')}>
              <span className="mt-0.5 shrink-0">{ICON[status] ?? ICON.included}</span>
              <div className="min-w-0"><p className="truncate text-ink-100">{t.name}</p><p className="truncate text-[10px] text-ink-500">{t.play}</p></div>
            </li>
          )
        })}
      </ol>
    </div>
  )
}
