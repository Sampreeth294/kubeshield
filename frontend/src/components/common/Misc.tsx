import { Check, Copy } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { cn } from '@/utils/format'

export function PageHeader({ title, description, actions, eyebrow }: { title: string; description?: ReactNode; actions?: ReactNode; eyebrow?: string }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        {eyebrow && <p className="label mb-1 text-accent-400">{eyebrow}</p>}
        <h1 className="text-2xl font-semibold tracking-tight text-white">{title}</h1>
        {description && <p className="mt-1 max-w-3xl text-sm text-ink-300">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  )
}

export function Stat({ label, value, hint, icon, tone = 'brand' }: { label: string; value: ReactNode; hint?: ReactNode; icon?: ReactNode; tone?: 'brand' | 'cyan' | 'violet' | 'green' | 'red' | 'amber' }) {
  const toneCls = { brand: 'text-brand-400 bg-brand-500/10', cyan: 'text-accent-400 bg-accent-500/10', violet: 'text-violet-400 bg-violet-500/10',
    green: 'text-emerald-300 bg-emerald-500/10', red: 'text-red-300 bg-red-500/10', amber: 'text-amber-300 bg-amber-500/10' }[tone]
  return (
    <div className="card flex items-start justify-between gap-3 p-4 transition hover:border-ink-600">
      <div className="min-w-0">
        <p className="label">{label}</p>
        <div className="mt-1.5 text-2xl font-semibold tabular-nums text-white">{value ?? '—'}</div>
        {hint && <p className="mt-0.5 truncate text-xs text-ink-400">{hint}</p>}
      </div>
      {icon && <div className={cn('rounded-xl p-2.5', toneCls)}>{icon}</div>}
    </div>
  )
}

export function CodeBlock({ code, language, className, maxHeight = 'max-h-[28rem]' }: { code: string; language?: string; className?: string; maxHeight?: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <div className={cn('group relative overflow-hidden rounded-xl border border-ink-700 bg-ink-950', className)}>
      <div className="flex items-center justify-between border-b border-ink-800 px-3 py-1.5">
        <span className="font-mono text-[10px] uppercase tracking-wider text-ink-400">{language ?? 'text'}</span>
        <button className="flex items-center gap-1 text-[11px] text-ink-400 hover:text-ink-100"
          onClick={() => { navigator.clipboard?.writeText(code); setCopied(true); setTimeout(() => setCopied(false), 1500) }}>
          {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}{copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre className={cn('overflow-auto p-3 font-mono text-[12px] leading-relaxed text-ink-200', maxHeight)}><code>{code}</code></pre>
    </div>
  )
}

export function KeyValue({ items }: { items: [ReactNode, ReactNode][] }) {
  return (
    <dl className="divide-y divide-ink-700/50 text-sm">
      {items.map(([k, v], i) => (
        <div key={i} className="flex items-start justify-between gap-4 py-2">
          <dt className="shrink-0 text-ink-400">{k}</dt>
          <dd className="min-w-0 break-words text-right font-medium text-ink-100">{v ?? '—'}</dd>
        </div>
      ))}
    </dl>
  )
}

export function Tooltip({ label, children, side = 'right' }: { label: string; children: ReactNode; side?: 'right' | 'bottom' }) {
  return (
    <span className="group/tt relative inline-flex">
      {children}
      <span className={cn('pointer-events-none absolute z-50 whitespace-nowrap rounded-md border border-ink-600 bg-ink-800 px-2 py-1 text-xs text-ink-100 opacity-0 shadow-lg transition group-hover/tt:opacity-100',
        side === 'right' ? 'left-full top-1/2 ml-2 -translate-y-1/2' : 'left-1/2 top-full mt-2 -translate-x-1/2')}>{label}</span>
    </span>
  )
}

export function Select({ value, onChange, options, className, ariaLabel }: { value: string; onChange: (v: string) => void; options: { value: string; label: string }[]; className?: string; ariaLabel?: string }) {
  return (
    <select aria-label={ariaLabel} value={value} onChange={(e) => onChange(e.target.value)} className={cn('input w-auto py-1.5 pr-8', className)}>
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  )
}
