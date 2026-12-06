import { Clock, Terminal as TerminalIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useAppStore } from '@/context/appStore'
import { cn, duration } from '@/utils/format'
import { StatusBadge } from '../common/Badge'

function lineClass(stream: string, line: string) {
  if (stream === 'system') return 'text-accent-400 font-medium'
  if (/^(fatal|failed):/.test(line) || /Operation failed/.test(line)) return 'text-red-400'
  if (/^changed:/.test(line)) return 'text-amber-300'
  if (/^ok:/.test(line) || /\bPASS\b|Operation verified successfully/.test(line)) return 'text-emerald-400'
  if (/^(TASK|PLAY)/.test(line)) return 'text-brand-400'
  if (stream === 'stderr') return 'text-ink-300'
  return 'text-ink-200'
}

/** Real-time output of a backend job (streamed over WebSocket by useJobWatcher). */
export function LiveTerminal({ jobId, className, height = 'h-96' }: { jobId: string | null | undefined; className?: string; height?: string }) {
  const job = useAppStore((s) => (jobId ? s.jobs[jobId] : undefined))
  const ref = useRef<HTMLDivElement>(null)
  const [follow, setFollow] = useState(true)
  const [now, setNow] = useState(Date.now())

  useEffect(() => { if (follow && ref.current) ref.current.scrollTop = ref.current.scrollHeight }, [job?.lines.length, follow])
  useEffect(() => {
    if (job?.summary.status !== 'running') return
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [job?.summary.status])

  if (!job) {
    return (
      <div className={cn('flex flex-col items-center justify-center rounded-xl border border-dashed border-ink-700 bg-ink-950/60 text-xs text-ink-400', height, className)}>
        <TerminalIcon className="mb-2 h-5 w-5" />Run an operation to see its live output here.
      </div>
    )
  }
  const start = new Date(job.summary.created_at).getTime()
  const end = job.summary.finished_at ? new Date(job.summary.finished_at).getTime() : now
  return (
    <div className={cn('flex flex-col overflow-hidden rounded-xl border border-ink-700 bg-[#03060d]', className)}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ink-800 bg-ink-900/80 px-3 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex gap-1"><i className="h-2.5 w-2.5 rounded-full bg-red-500/70" /><i className="h-2.5 w-2.5 rounded-full bg-amber-400/70" /><i className="h-2.5 w-2.5 rounded-full bg-emerald-500/70" /></span>
          <span className="truncate font-mono text-xs text-ink-300">{job.summary.title}</span>
        </div>
        <div className="flex items-center gap-3 text-[11px] text-ink-400">
          <span className="flex items-center gap-1"><Clock className="h-3 w-3" />{duration(end - start)}</span>
          <span>{job.lines.length} lines</span>
          <label className="flex cursor-pointer items-center gap-1"><input type="checkbox" checked={follow} onChange={(e) => setFollow(e.target.checked)} className="accent-brand-500" />follow</label>
          <StatusBadge status={job.summary.status} label={job.summary.status === 'running' ? 'Operation in progress' : undefined} />
        </div>
      </div>
      <div ref={ref} className={cn('overflow-auto px-3 py-2 font-mono text-[12px] leading-5', height)}>
        {job.lines.map((l, i) => (
          <div key={i} className={cn('whitespace-pre-wrap break-all', lineClass(l.stream, l.line))}>{l.line || ' '}</div>
        ))}
        {job.summary.status === 'running' && <span className="inline-block h-4 w-2 animate-pulse bg-ink-300" />}
      </div>
      {job.summary.status === 'failed' && job.summary.error && (
        <div className="border-t border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">Operation failed with the actual error: {job.summary.error}</div>
      )}
      {job.summary.status === 'succeeded' && (
        <div className="border-t border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">Operation verified successfully</div>
      )}
    </div>
  )
}
