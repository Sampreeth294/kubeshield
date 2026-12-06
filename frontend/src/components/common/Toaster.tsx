import { AnimatePresence, motion } from 'framer-motion'
import { CheckCircle2, Info, Loader2, X, XCircle } from 'lucide-react'
import { useAppStore } from '@/context/appStore'
import { cn } from '@/utils/format'

export function Toaster() {
  const toasts = useAppStore((s) => s.toasts)
  const dismiss = useAppStore((s) => s.dismiss)
  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-[60] flex w-[22rem] flex-col gap-2">
      <AnimatePresence>
        {toasts.map((t) => (
          <motion.div key={t.id} layout initial={{ opacity: 0, x: 40 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 40 }}
            className={cn('card pointer-events-auto flex items-start gap-3 p-3.5',
              t.kind === 'success' && 'border-emerald-500/40', t.kind === 'error' && 'border-red-500/40')}>
            {t.kind === 'success' && <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400" />}
            {t.kind === 'error' && <XCircle className="h-5 w-5 shrink-0 text-red-400" />}
            {t.kind === 'info' && <Info className="h-5 w-5 shrink-0 text-brand-400" />}
            {t.kind === 'progress' && <Loader2 className="h-5 w-5 shrink-0 animate-spin text-accent-400" />}
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-ink-100">{t.title}</p>
              {t.message && <p className="mt-0.5 break-words text-xs text-ink-300">{t.message}</p>}
            </div>
            <button onClick={() => dismiss(t.id)} className="text-ink-400 hover:text-ink-100" aria-label="Dismiss"><X className="h-4 w-4" /></button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  )
}
