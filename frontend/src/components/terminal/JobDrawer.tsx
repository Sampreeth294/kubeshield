import { AnimatePresence, motion } from 'framer-motion'
import { X } from 'lucide-react'
import { useAppStore } from '@/context/appStore'
import { cn, relative } from '@/utils/format'
import { StatusBadge } from '../common/Badge'
import { LiveTerminal } from './LiveTerminal'

/** Slide-over with every operation started in this browser session and its live log. */
export function JobDrawer() {
  const id = useAppStore((s) => s.drawerJobId)
  const open = useAppStore((s) => s.openDrawer)
  const jobs = useAppStore((s) => s.jobs)
  const list = Object.values(jobs).sort((a, b) => b.summary.created_at.localeCompare(a.summary.created_at))
  return (
    <AnimatePresence>
      {id && (
        <>
          <motion.div className="fixed inset-0 z-40 bg-ink-950/60" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => open(null)} />
          <motion.aside initial={{ x: '100%' }} animate={{ x: 0 }} exit={{ x: '100%' }} transition={{ type: 'spring', damping: 30, stiffness: 300 }}
            className="fixed inset-y-0 right-0 z-50 flex w-full max-w-3xl flex-col border-l border-ink-700 bg-ink-900">
            <header className="flex items-center justify-between border-b border-ink-700 px-5 py-3">
              <h3 className="text-sm font-semibold">Operations</h3>
              <button onClick={() => open(null)} className="rounded p-1 text-ink-400 hover:bg-ink-700" aria-label="Close"><X className="h-4 w-4" /></button>
            </header>
            <div className="flex gap-2 overflow-x-auto border-b border-ink-800 px-5 py-2">
              {list.map((j) => (
                <button key={j.summary.id} onClick={() => open(j.summary.id)}
                  className={cn('flex shrink-0 items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs',
                    j.summary.id === id ? 'border-brand-500 bg-brand-500/10' : 'border-ink-700 hover:border-ink-500')}>
                  <StatusBadge status={j.summary.status} />
                  <span className="max-w-[14rem] truncate">{j.summary.title}</span>
                  <span className="text-ink-400">{relative(j.summary.created_at)}</span>
                </button>
              ))}
            </div>
            <div className="flex-1 overflow-hidden p-4">
              <LiveTerminal jobId={id} height="h-[calc(100vh-11rem)]" />
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  )
}
