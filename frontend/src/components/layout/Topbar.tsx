import { AnimatePresence, motion } from 'framer-motion'
import { Bell, ChevronRight, Menu, RefreshCw, ShieldCheck, ShieldOff, UserRound } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useAppStore } from '@/context/appStore'
import { useApi } from '@/hooks/useApi'
import { systemService } from '@/services/systemService'
import { cn, relative } from '@/utils/format'
import { StatusBadge } from '../common/Badge'
import { Tabs } from '../common/Tabs'
import { NAV } from './nav'

function SystemStatus() {
  const { data, error } = useApi(() => systemService.integrations(), [], { interval: 30000 })
  if (error) return <span className="flex items-center gap-2 text-xs text-red-300"><span className="h-2 w-2 rounded-full bg-red-500" />Backend unreachable</span>
  if (!data) return <span className="skeleton h-4 w-28" />
  const entries = Object.entries(data)
  const up = entries.filter(([, v]) => v.status === 'up' || v.status === 'running').length
  const tone = up === entries.length ? 'bg-emerald-400' : up >= entries.length - 2 ? 'bg-amber-400' : 'bg-red-400'
  return (
    <Link to="/" className="hidden items-center gap-2 rounded-lg border border-ink-700 px-2.5 py-1.5 text-xs text-ink-300 hover:border-ink-500 md:flex" title={entries.map(([k, v]) => `${k}: ${v.status}`).join('\n')}>
      <span className={cn('h-2 w-2 rounded-full', tone)} />{up}/{entries.length} integrations online
    </Link>
  )
}

function Notifications() {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const jobs = useAppStore((s) => s.jobs)
  const openDrawer = useAppStore((s) => s.openDrawer)
  const running = Object.values(jobs).filter((j) => j.summary.status === 'running')
  const { data } = useApi(() => systemService.events({ page_size: 8 }), [open], { enabled: open })
  useEffect(() => {
    const onClick = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', onClick)
    return () => document.removeEventListener('mousedown', onClick)
  }, [])
  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen((o) => !o)} className="relative rounded-lg p-2 text-ink-300 hover:bg-ink-800 hover:text-ink-100" aria-label="Notifications">
        <Bell className="h-[18px] w-[18px]" />
        {running.length > 0 && <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-accent-500 px-1 text-[10px] font-bold text-ink-950">{running.length}</span>}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }}
            className="card absolute right-0 z-50 mt-2 w-96 overflow-hidden">
            {running.length > 0 && (
              <div className="border-b border-ink-700 p-3">
                <p className="label mb-2">Operations in progress</p>
                {running.map((j) => (
                  <button key={j.summary.id} onClick={() => { openDrawer(j.summary.id); setOpen(false) }} className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-xs hover:bg-ink-800">
                    <span className="truncate">{j.summary.title}</span><StatusBadge status="running" label="Running" />
                  </button>
                ))}
              </div>
            )}
            <div className="max-h-80 overflow-y-auto p-3">
              <p className="label mb-2">Recent activity (MongoDB)</p>
              {(data?.items ?? []).map((e) => (
                <div key={e.id} className="flex gap-2 rounded-md px-2 py-1.5 text-xs hover:bg-ink-800">
                  <span className={cn('mt-1 h-1.5 w-1.5 shrink-0 rounded-full', e.level === 'error' ? 'bg-red-400' : 'bg-brand-400')} />
                  <div className="min-w-0"><p className="truncate text-ink-100">{e.message}</p><p className="text-ink-400">{e.event_type} · {relative(e.timestamp)}</p></div>
                </div>
              ))}
              {data && data.items.length === 0 && <p className="text-xs text-ink-400">No activity recorded yet.</p>}
            </div>
            <Link to="/activity" onClick={() => setOpen(false)} className="block border-t border-ink-700 px-3 py-2 text-center text-xs text-brand-400 hover:bg-ink-800">View full history</Link>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

export function Topbar() {
  const { pathname } = useLocation()
  const item = NAV.find((n) => (n.path === '/' ? pathname === '/' : pathname.startsWith(n.path)))
  const env = useAppStore((s) => s.environment)
  const setEnv = useAppStore((s) => s.setEnvironment)
  const refresh = useAppStore((s) => s.refresh)
  const token = useAppStore((s) => s.token)
  const setMobile = useAppStore((s) => s.setMobileNav)
  const [spin, setSpin] = useState(false)
  return (
    <header className="sticky top-0 z-30 border-b border-ink-800 bg-ink-950/75 backdrop-blur-xl">
      <div className="flex h-16 items-center gap-3 px-4 lg:px-8">
        <button className="rounded-lg p-2 text-ink-300 hover:bg-ink-800 lg:hidden" onClick={() => setMobile(true)} aria-label="Open navigation"><Menu className="h-5 w-5" /></button>
        <div className="min-w-0 flex-1">
          <nav className="flex items-center gap-1 text-[11px] text-ink-400" aria-label="Breadcrumb">
            <Link to="/" className="hover:text-ink-200">KubeShield</Link>
            {item && item.path !== '/' && <><ChevronRight className="h-3 w-3" /><span>{item.group}</span></>}
          </nav>
          <p className="truncate text-sm font-semibold text-white">{item?.label ?? 'Not found'}</p>
        </div>
        <SystemStatus />
        <div className="hidden sm:block">
          <Tabs tabs={[{ id: 'insecure', label: 'Insecure' }, { id: 'hardened', label: 'Hardened' }]} value={env} onChange={setEnv} />
        </div>
        <button onClick={() => { setSpin(true); refresh(); setTimeout(() => setSpin(false), 700) }} className="rounded-lg p-2 text-ink-300 hover:bg-ink-800 hover:text-ink-100" aria-label="Refresh data">
          <RefreshCw className={cn('h-[18px] w-[18px]', spin && 'animate-spin')} />
        </button>
        <Notifications />
        <Link to="/settings" className="flex items-center gap-2 rounded-lg border border-ink-700 px-2 py-1.5 hover:border-ink-500" title={token ? 'Operator token set for this session' : 'Read-only: set the operator token in Settings'}>
          <span className="rounded-md bg-ink-700 p-1"><UserRound className="h-3.5 w-3.5 text-ink-200" /></span>
          <span className="hidden text-xs md:inline">{token ? 'Operator' : 'Read-only'}</span>
          {token ? <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" /> : <ShieldOff className="h-3.5 w-3.5 text-amber-400" />}
        </Link>
      </div>
    </header>
  )
}
