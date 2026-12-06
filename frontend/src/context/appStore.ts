import { create } from 'zustand'
import type { JobLine, JobSummary, LabEnv } from '@/types'

export interface Toast { id: number; kind: 'success' | 'error' | 'info' | 'progress'; title: string; message?: string }

export interface TrackedJob { summary: JobSummary; lines: JobLine[] }

interface AppState {
  token: string
  environment: LabEnv
  sidebarCollapsed: boolean
  mobileNavOpen: boolean
  refreshKey: number
  jobs: Record<string, TrackedJob>
  drawerJobId: string | null
  toasts: Toast[]
  setToken: (t: string) => void
  setEnvironment: (e: LabEnv) => void
  toggleSidebar: () => void
  setMobileNav: (open: boolean) => void
  refresh: () => void
  trackJob: (job: JobSummary) => void
  appendLine: (id: string, line: JobLine) => void
  finishJob: (id: string, patch: Partial<JobSummary>) => void
  openDrawer: (id: string | null) => void
  toast: (t: Omit<Toast, 'id'>) => void
  dismiss: (id: number) => void
}

const storedToken = sessionStorage.getItem('kubeshield.token') ?? ''
const storedEnv = (localStorage.getItem('kubeshield.env') as LabEnv) || 'hardened'
const MAX_LINES = 6000
let toastSeq = 1

export const useAppStore = create<AppState>((set) => ({
  token: storedToken,
  environment: storedEnv,
  sidebarCollapsed: localStorage.getItem('kubeshield.sidebar') === 'collapsed',
  mobileNavOpen: false,
  refreshKey: 0,
  jobs: {},
  drawerJobId: null,
  toasts: [],
  setToken: (token) => {
    if (token) sessionStorage.setItem('kubeshield.token', token)
    else sessionStorage.removeItem('kubeshield.token')
    set({ token })
  },
  setEnvironment: (environment) => {
    localStorage.setItem('kubeshield.env', environment)
    set({ environment })
  },
  toggleSidebar: () =>
    set((s) => {
      localStorage.setItem('kubeshield.sidebar', s.sidebarCollapsed ? 'expanded' : 'collapsed')
      return { sidebarCollapsed: !s.sidebarCollapsed }
    }),
  setMobileNav: (mobileNavOpen) => set({ mobileNavOpen }),
  refresh: () => set((s) => ({ refreshKey: s.refreshKey + 1 })),
  trackJob: (job) => set((s) => ({ jobs: { ...s.jobs, [job.id]: s.jobs[job.id] ?? { summary: job, lines: [] } } })),
  appendLine: (id, line) =>
    set((s) => {
      const j = s.jobs[id]
      if (!j) return {}
      const lines = j.lines.length >= MAX_LINES ? [...j.lines.slice(-MAX_LINES + 1), line] : [...j.lines, line]
      return { jobs: { ...s.jobs, [id]: { ...j, lines } } }
    }),
  finishJob: (id, patch) =>
    set((s) => {
      const j = s.jobs[id]
      if (!j) return {}
      return { jobs: { ...s.jobs, [id]: { ...j, summary: { ...j.summary, ...patch } } } }
    }),
  openDrawer: (drawerJobId) => set({ drawerJobId }),
  toast: (t) => {
    const id = toastSeq++
    set((s) => ({ toasts: [...s.toasts, { ...t, id }] }))
    setTimeout(() => set((s) => ({ toasts: s.toasts.filter((x) => x.id !== id) })), t.kind === 'error' ? 9000 : 5000)
  },
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((x) => x.id !== id) })),
}))
