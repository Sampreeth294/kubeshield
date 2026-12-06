import { CheckCircle2, CircleHelp, Loader2, XCircle, AlertTriangle } from 'lucide-react'
import type { ReactNode } from 'react'
import { cn } from '@/utils/format'

const tones = {
  green: 'bg-emerald-500/10 text-emerald-300 ring-emerald-500/30',
  red: 'bg-red-500/10 text-red-300 ring-red-500/30',
  amber: 'bg-amber-500/10 text-amber-300 ring-amber-500/30',
  blue: 'bg-brand-500/10 text-brand-400 ring-brand-500/30',
  cyan: 'bg-accent-500/10 text-accent-400 ring-accent-500/30',
  violet: 'bg-violet-500/10 text-violet-400 ring-violet-500/30',
  orange: 'bg-orange-500/10 text-orange-300 ring-orange-500/30',
  gray: 'bg-ink-600/40 text-ink-300 ring-ink-500/40',
}
export type Tone = keyof typeof tones

export function Badge({ tone = 'gray', children, className, icon }: { tone?: Tone; children: ReactNode; className?: string; icon?: ReactNode }) {
  return (
    <span className={cn('inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset', tones[tone], className)}>
      {icon}
      {children}
    </span>
  )
}

const statusMap: Record<string, { tone: Tone; label: string }> = {
  up: { tone: 'green', label: 'Connected' }, running: { tone: 'green', label: 'Running' }, ok: { tone: 'green', label: 'OK' },
  pass: { tone: 'green', label: 'Passed' }, succeeded: { tone: 'green', label: 'Succeeded' }, built: { tone: 'green', label: 'Built' },
  pushed: { tone: 'green', label: 'Pushed' }, deployed: { tone: 'green', label: 'Deployed' }, completed: { tone: 'green', label: 'Completed' },
  scanned: { tone: 'green', label: 'Scanned' }, Running: { tone: 'green', label: 'Running' }, Succeeded: { tone: 'blue', label: 'Succeeded' },
  fail: { tone: 'red', label: 'Failed' }, failed: { tone: 'red', label: 'Failed' }, down: { tone: 'red', label: 'Down' },
  error: { tone: 'red', label: 'Error' }, Failed: { tone: 'red', label: 'Failed' }, CrashLoopBackOff: { tone: 'red', label: 'CrashLoopBackOff' },
  unknown: { tone: 'amber', label: 'Unknown' }, warning: { tone: 'amber', label: 'Warning' }, stopped: { tone: 'amber', label: 'Stopped' },
  Pending: { tone: 'amber', label: 'Pending' }, pending: { tone: 'gray', label: 'Pending' }, building: { tone: 'blue', label: 'Building' },
  pushing: { tone: 'blue', label: 'Pushing' }, not_installed: { tone: 'gray', label: 'Not installed' },
  not_configured: { tone: 'gray', label: 'Not configured' }, logged_out: { tone: 'amber', label: 'Not logged in' },
  not_initialized: { tone: 'gray', label: 'Not initialised' }, not_created: { tone: 'gray', label: 'Not created' },
  deleted: { tone: 'gray', label: 'Deleted' }, open: { tone: 'red', label: 'Open' }, resolved: { tone: 'green', label: 'Resolved' },
}

export function StatusBadge({ status, label }: { status?: string | null; label?: string }) {
  const s = statusMap[status ?? ''] ?? { tone: 'gray' as Tone, label: status ?? '—' }
  const icon =
    s.tone === 'green' ? <CheckCircle2 className="h-3 w-3" /> :
    s.tone === 'red' ? <XCircle className="h-3 w-3" /> :
    status === 'running' || status === 'building' || status === 'pushing' ? <Loader2 className="h-3 w-3 animate-spin" /> :
    s.tone === 'amber' ? <AlertTriangle className="h-3 w-3" /> : <CircleHelp className="h-3 w-3" />
  return <Badge tone={s.tone} icon={status === 'running' && s.tone === 'green' ? <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_6px] shadow-emerald-400" /> : icon}>{label ?? s.label}</Badge>
}

const sevTone: Record<string, Tone> = { critical: 'red', high: 'orange', medium: 'amber', low: 'blue', unknown: 'gray' }
export function SeverityBadge({ severity }: { severity: string }) {
  const s = (severity || 'unknown').toLowerCase()
  return <Badge tone={sevTone[s] ?? 'gray'} className="uppercase tracking-wide">{s}</Badge>
}
