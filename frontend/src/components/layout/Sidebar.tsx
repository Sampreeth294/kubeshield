import { AnimatePresence, motion } from 'framer-motion'
import { ChevronsLeft, ChevronsRight, X } from 'lucide-react'
import { NavLink } from 'react-router-dom'
import { useAppStore } from '@/context/appStore'
import { cn } from '@/utils/format'
import { Tooltip } from '../common/Misc'
import { BRAND_ICON, NAV } from './nav'

function NavContent({ collapsed, onNavigate }: { collapsed: boolean; onNavigate?: () => void }) {
  const groups = [...new Set(NAV.map((n) => n.group))]
  const Brand = BRAND_ICON
  return (
    <div className="flex h-full flex-col">
      <div className={cn('flex items-center gap-2.5 px-4 py-5', collapsed && 'justify-center px-0')}>
        <div className="rounded-xl bg-gradient-to-br from-brand-500 to-accent-500 p-2 shadow-[0_8px_24px_-8px] shadow-brand-500/60">
          <Brand className="h-5 w-5 text-ink-950" strokeWidth={2.5} />
        </div>
        {!collapsed && (
          <div>
            <p className="text-[15px] font-semibold leading-none tracking-tight text-white">KubeShield</p>
            <p className="mt-1 text-[10px] uppercase tracking-[0.18em] text-ink-400">DevSecOps Lab</p>
          </div>
        )}
      </div>
      <nav className="flex-1 space-y-4 overflow-y-auto px-3 pb-4">
        {groups.map((g) => (
          <div key={g}>
            {!collapsed && <p className="label mb-1.5 px-2.5 text-[10px]">{g}</p>}
            <ul className="space-y-0.5">
              {NAV.filter((n) => n.group === g).map(({ path, label, icon: Icon }) => {
                const link = (
                  <NavLink to={path} end={path === '/'} onClick={onNavigate}
                    className={({ isActive }) => cn(
                      'group relative flex items-center gap-3 rounded-lg px-2.5 py-2 text-[13px] font-medium transition-colors',
                      collapsed && 'justify-center',
                      isActive ? 'bg-brand-500/12 text-white' : 'text-ink-300 hover:bg-ink-800 hover:text-ink-100')}>
                    {({ isActive }) => (
                      <>
                        {isActive && <motion.span layoutId="nav-active" className="absolute inset-y-1.5 left-0 w-[3px] rounded-r bg-gradient-to-b from-brand-400 to-accent-400" />}
                        <Icon className={cn('h-[18px] w-[18px] shrink-0', isActive ? 'text-brand-400' : 'text-ink-400 group-hover:text-ink-200')} />
                        {!collapsed && <span className="truncate">{label}</span>}
                      </>
                    )}
                  </NavLink>
                )
                return <li key={path}>{collapsed ? <Tooltip label={label}>{link}</Tooltip> : link}</li>
              })}
            </ul>
          </div>
        ))}
      </nav>
    </div>
  )
}

export function Sidebar() {
  const collapsed = useAppStore((s) => s.sidebarCollapsed)
  const toggle = useAppStore((s) => s.toggleSidebar)
  const mobileOpen = useAppStore((s) => s.mobileNavOpen)
  const setMobile = useAppStore((s) => s.setMobileNav)
  return (
    <>
      <aside className={cn('sticky top-0 hidden h-screen shrink-0 flex-col border-r border-ink-800 bg-ink-900/70 backdrop-blur transition-[width] duration-200 lg:flex',
        collapsed ? 'w-[72px]' : 'w-64')}>
        <NavContent collapsed={collapsed} />
        <button onClick={toggle} className="m-3 flex items-center justify-center gap-2 rounded-lg border border-ink-700 py-1.5 text-xs text-ink-400 hover:bg-ink-800 hover:text-ink-100"
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}>
          {collapsed ? <ChevronsRight className="h-4 w-4" /> : <><ChevronsLeft className="h-4 w-4" />Collapse</>}
        </button>
      </aside>
      <AnimatePresence>
        {mobileOpen && (
          <>
            <motion.div className="fixed inset-0 z-40 bg-ink-950/70 lg:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setMobile(false)} />
            <motion.aside initial={{ x: -280 }} animate={{ x: 0 }} exit={{ x: -280 }} transition={{ type: 'spring', damping: 30, stiffness: 300 }}
              className="fixed inset-y-0 left-0 z-50 w-64 border-r border-ink-800 bg-ink-900 lg:hidden">
              <button className="absolute right-3 top-5 rounded p-1 text-ink-400 hover:bg-ink-800" onClick={() => setMobile(false)} aria-label="Close navigation"><X className="h-4 w-4" /></button>
              <NavContent collapsed={false} onNavigate={() => setMobile(false)} />
            </motion.aside>
          </>
        )}
      </AnimatePresence>
    </>
  )
}
