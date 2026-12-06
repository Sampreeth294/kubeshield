import type { CommandResult } from '@/types'
import { duration } from '@/utils/format'
import { StatusBadge } from '../common/Badge'

/** Output of a short synchronous command executed by the backend. */
export function CommandOutput({ result }: { result: CommandResult }) {
  return (
    <div className="overflow-hidden rounded-xl border border-ink-700 bg-[#03060d] font-mono text-[12px]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ink-800 bg-ink-900/80 px-3 py-2">
        <span className="truncate text-ink-200"><span className="text-accent-400">$</span> {result.command}</span>
        <span className="flex items-center gap-3 text-[11px] text-ink-400">exit {result.exit_code} · {duration(result.duration_ms)} <StatusBadge status={result.status === 'success' ? 'succeeded' : 'failed'} /></span>
      </div>
      {result.stdout && <pre className="max-h-64 overflow-auto whitespace-pre-wrap px-3 py-2 text-ink-200">{result.stdout}</pre>}
      {result.stderr && <pre className="max-h-48 overflow-auto whitespace-pre-wrap border-t border-ink-800 px-3 py-2 text-red-300">{result.stderr}</pre>}
    </div>
  )
}
