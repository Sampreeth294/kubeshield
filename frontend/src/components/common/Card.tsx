import { motion } from 'framer-motion'
import type { ReactNode } from 'react'
import { cn } from '@/utils/format'

interface Props { title?: ReactNode; subtitle?: ReactNode; actions?: ReactNode; children?: ReactNode; className?: string; bodyClassName?: string; icon?: ReactNode }

export function Card({ title, subtitle, actions, children, className, bodyClassName, icon }: Props) {
  return (
    <motion.section
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className={cn('card', className)}
    >
      {(title || actions) && (
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-ink-700/60 px-5 py-3.5">
          <div className="flex min-w-0 items-center gap-2.5">
            {icon && <span className="text-brand-400">{icon}</span>}
            <div className="min-w-0">
              <h3 className="truncate text-sm font-semibold text-ink-100">{title}</h3>
              {subtitle && <p className="truncate text-xs text-ink-400">{subtitle}</p>}
            </div>
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className={cn('p-5', bodyClassName)}>{children}</div>
    </motion.section>
  )
}
