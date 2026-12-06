import { CheckCircle2, ChevronDown, CircleHelp, XCircle } from 'lucide-react'
import { useState } from 'react'
import type { Check } from '@/types'
import { cn } from '@/utils/format'
import { SeverityBadge } from '../common/Badge'

export function CheckIcon({ status, className }: { status: string; className?: string }) {
  if (status === 'pass') return <CheckCircle2 className={cn('h-4 w-4 text-emerald-400', className)} />
  if (status === 'fail') return <XCircle className={cn('h-4 w-4 text-red-400', className)} />
  return <CircleHelp className={cn('h-4 w-4 text-amber-300', className)} />
}

export function CheckList({ checks }: { checks: Check[] }) {
  const [open, setOpen] = useState<string | null>(null)
  return (
    <ul className="divide-y divide-ink-800 rounded-xl border border-ink-700/70">
      {checks.map((c) => (
        <li key={c.id}>
          <button onClick={() => setOpen(open === c.id ? null : c.id)} className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-ink-800/40">
            <CheckIcon status={c.status} />
            <span className="w-12 shrink-0 font-mono text-[11px] text-ink-400">{c.id}</span>
            <span className="min-w-0 flex-1 truncate text-sm text-ink-100">{c.title}</span>
            <SeverityBadge severity={c.severity} />
            <ChevronDown className={cn('h-4 w-4 text-ink-400 transition', open === c.id && 'rotate-180')} />
          </button>
          {open === c.id && (
            <div className="space-y-2 bg-ink-900/50 px-4 py-3 text-xs">
              <p><span className="text-ink-400">Evidence: </span><span className="text-ink-100">{c.evidence || '—'}</span></p>
              <p><span className="text-ink-400">Recommendation: </span><span className="text-ink-200">{c.recommendation}</span></p>
              <p className="font-mono text-[11px] text-accent-400">$ {c.verification}</p>
            </div>
          )}
        </li>
      ))}
    </ul>
  )
}

export function ScoreRing({ score, size = 112, label }: { score: number | null | undefined; size?: number; label?: string }) {
  const r = size / 2 - 8
  const c = 2 * Math.PI * r
  const v = score ?? 0
  const color = v >= 80 ? '#22d3ee' : v >= 50 ? '#f59e0b' : '#ef4444'
  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} stroke="#16213a" strokeWidth={8} fill="none" />
        <circle cx={size / 2} cy={size / 2} r={r} stroke={color} strokeWidth={8} fill="none" strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={score === null || score === undefined ? c : c * (1 - v / 100)} style={{ transition: 'stroke-dashoffset 900ms ease' }} />
      </svg>
      <div className="absolute text-center">
        <p className="text-2xl font-semibold text-white">{score ?? '—'}</p>
        <p className="text-[10px] uppercase tracking-wider text-ink-400">{label ?? 'score'}</p>
      </div>
    </div>
  )
}
