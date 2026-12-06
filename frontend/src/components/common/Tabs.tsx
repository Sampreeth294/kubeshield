import { motion } from 'framer-motion'
import { cn } from '@/utils/format'

export function Tabs<T extends string>({ tabs, value, onChange, className }: { tabs: { id: T; label: string; count?: number }[]; value: T; onChange: (v: T) => void; className?: string }) {
  return (
    <div className={cn('flex gap-1 overflow-x-auto rounded-xl border border-ink-700/60 bg-ink-900/70 p-1', className)} role="tablist">
      {tabs.map((t) => (
        <button key={t.id} role="tab" aria-selected={value === t.id} onClick={() => onChange(t.id)}
          className={cn('relative whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition', value === t.id ? 'text-white' : 'text-ink-300 hover:text-ink-100')}>
          {value === t.id && <motion.span layoutId={`tab-${tabs.map((x) => x.id).join('')}`} className="absolute inset-0 rounded-lg bg-ink-600/80" transition={{ type: 'spring', duration: 0.35 }} />}
          <span className="relative">{t.label}{t.count !== undefined && <span className="ml-1.5 text-ink-400">{t.count}</span>}</span>
        </button>
      ))}
    </div>
  )
}

export function Segmented<T extends string>({ options, value, onChange }: { options: { id: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  return <Tabs tabs={options} value={value} onChange={onChange} />
}
