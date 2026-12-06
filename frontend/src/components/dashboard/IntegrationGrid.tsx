import { Boxes, Container, Database, GitBranch, Package, Radar, Server, Workflow, type LucideIcon } from 'lucide-react'
import type { Integrations } from '@/types'
import { cn } from '@/utils/format'
import { StatusBadge } from '../common/Badge'
import { Skeleton } from '../common/Feedback'

interface Item { key: keyof Integrations; label: string; icon: LucideIcon; detail: (i: Integrations) => string; status: (i: Integrations) => string }

const ITEMS: Item[] = [
  { key: 'docker', label: 'Docker', icon: Container, status: (i) => i.docker.status, detail: (i) => i.docker.status === 'up' ? `Engine ${i.docker.server_version} · ${i.docker.containers_running} running` : String(i.docker.error ?? i.docker.status) },
  { key: 'dockerhub', label: 'DockerHub', icon: Package, status: (i) => i.dockerhub.status, detail: (i) => i.dockerhub.username ? `${i.dockerhub.username} · ${i.dockerhub.logged_in ? 'logged in' : 'run docker login'}` : 'Set username in Settings' },
  { key: 'minikube', label: 'Minikube', icon: Server, status: (i) => i.minikube.status, detail: (i) => `profile ${i.minikube.profile ?? '—'}` },
  { key: 'kubernetes', label: 'Kubernetes', icon: Boxes, status: (i) => i.kubernetes.status, detail: (i) => i.kubernetes.server ? `server ${i.kubernetes.server}` : `context ${i.kubernetes.context ?? '—'} unreachable` },
  { key: 'git', label: 'GitHub', icon: GitBranch, status: (i) => i.git.status, detail: (i) => i.git.branch ? `${i.git.branch} · ${i.git.github ? 'GitHub remote' : 'no GitHub remote'}` : String(i.git.status) },
  { key: 'ansible', label: 'Ansible', icon: Workflow, status: (i) => i.ansible.status, detail: (i) => String(i.ansible.version ?? 'not installed') },
  { key: 'trivy', label: 'Trivy', icon: Radar, status: (i) => i.trivy.status, detail: (i) => i.trivy.version ? `v${i.trivy.version}` : 'not installed' },
  { key: 'mongodb', label: 'MongoDB', icon: Database, status: (i) => i.mongodb.status, detail: (i) => i.mongodb.status === 'up' ? `${i.mongodb.database} · v${i.mongodb.server_version}` : String(i.mongodb.error ?? 'down').slice(0, 80) },
]

export function IntegrationGrid({ data }: { data?: Integrations }) {
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
      {ITEMS.map(({ key, label, icon: Icon, detail, status }) => {
        const s = data ? status(data) : undefined
        const ok = s === 'up' || s === 'running'
        return (
          <div key={key} className="card group p-4 transition hover:-translate-y-0.5 hover:border-ink-600">
            <div className="flex items-center justify-between">
              <div className={cn('rounded-lg p-2', ok ? 'bg-emerald-500/10 text-emerald-300' : 'bg-ink-700/60 text-ink-300')}><Icon className="h-4 w-4" /></div>
              {data ? <StatusBadge status={s} /> : <Skeleton className="h-4 w-16" />}
            </div>
            <p className="mt-3 text-sm font-semibold text-ink-100">{label}</p>
            <div className="mt-0.5 truncate text-xs text-ink-400" title={data ? detail(data) : ''}>{data ? detail(data) : <Skeleton className="mt-1 h-3 w-24" />}</div>
          </div>
        )
      })}
    </div>
  )
}
