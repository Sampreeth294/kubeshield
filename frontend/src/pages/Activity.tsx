import { Database, Filter } from 'lucide-react'
import { useState } from 'react'
import { Badge } from '@/components/common/Badge'
import { Card } from '@/components/common/Card'
import { ErrorState, SkeletonRows } from '@/components/common/Feedback'
import { CodeBlock, PageHeader, Select } from '@/components/common/Misc'
import { Modal } from '@/components/common/Modal'
import { Pagination } from '@/components/tables/Pagination'
import { useApi } from '@/hooks/useApi'
import { systemService } from '@/services/systemService'
import type { SystemEvent } from '@/types'
import { dateTime, relative } from '@/utils/format'

const TYPES = [
  ['', 'All activity'], ['docker.build', 'Docker builds'], ['scanner', 'Image & config scans'], ['dockerhub', 'DockerHub pushes/pulls'],
  ['kubernetes', 'Kubernetes deployments'], ['rbac', 'RBAC changes'], ['ansible', 'Ansible executions'], ['git', 'Git commits & pushes'],
  ['report', 'Report generation'], ['audit', 'Audits'], ['settings', 'Settings'], ['system', 'System'],
]

export default function Activity() {
  const [filters, setFilters] = useState({ event_type: '', level: '', date_from: '', date_to: '', q: '' })
  const [page, setPage] = useState(1)
  const params: Record<string, unknown> = { ...Object.fromEntries(Object.entries(filters).filter(([, v]) => v)), page, page_size: 20 }
  if (params.date_to) params.date_to = `${params.date_to}T23:59:59`
  const events = useApi(() => systemService.events(params), [JSON.stringify(filters), page])
  const collections = useApi(() => systemService.collections(), [])
  const [coll, setColl] = useState<string | null>(null)
  const docs = useApi(() => (coll ? systemService.collection(coll) : Promise.resolve(null)), [coll])
  const set = (k: keyof typeof filters, v: string) => { setFilters((f) => ({ ...f, [k]: v })); setPage(1) }

  return (
    <>
      <PageHeader eyebrow="Report" title="Activity History" description="A centralized timeline of every operation, read from the system_events collection in MongoDB." />
      <Card title="MongoDB records" subtitle="kubeshield_db – click a collection to browse its latest documents" icon={<Database className="h-4 w-4" />}>
        {collections.error ? <ErrorState error={collections.error} status={collections.status} /> : (
          <div className="grid grid-cols-2 gap-2 md:grid-cols-4 xl:grid-cols-6">
            {(collections.data ?? []).map((c) => (
              <button key={c.name} onClick={() => setColl(c.name)} className="rounded-xl border border-ink-700 bg-ink-900/50 p-3 text-left transition hover:border-brand-500/60">
                <p className="font-mono text-[11px] text-ink-300">{c.name}</p><p className="mt-1 text-xl font-semibold text-white">{c.count}</p>
              </button>
            ))}
          </div>
        )}
      </Card>
      <Card title="Timeline" icon={<Filter className="h-4 w-4" />}>
        <div className="mb-4 flex flex-wrap gap-2">
          <Select ariaLabel="Activity type" value={filters.event_type} onChange={(v) => set('event_type', v)} options={TYPES.map(([value, label]) => ({ value, label }))} />
          <Select ariaLabel="Level" value={filters.level} onChange={(v) => set('level', v)} options={[{ value: '', label: 'All levels' }, { value: 'info', label: 'Info' }, { value: 'error', label: 'Errors' }]} />
          <label className="flex items-center gap-1 text-xs text-ink-400">From <input type="date" className="input w-auto py-1.5" value={filters.date_from} onChange={(e) => set('date_from', e.target.value)} /></label>
          <label className="flex items-center gap-1 text-xs text-ink-400">To <input type="date" className="input w-auto py-1.5" value={filters.date_to} onChange={(e) => set('date_to', e.target.value)} /></label>
          <input className="input min-w-[12rem] flex-1" placeholder="Search messages…" value={filters.q} onChange={(e) => set('q', e.target.value)} />
        </div>
        {events.error ? <ErrorState error={events.error} status={events.status} /> : !events.data ? <SkeletonRows rows={8} /> : (
          <>
            <ol className="relative space-y-4 border-l border-ink-700 pl-6">
              {events.data.items.map((e: SystemEvent) => (
                <li key={e.id} className="relative">
                  <span className={`absolute -left-[31px] top-1 h-3 w-3 rounded-full ring-4 ring-ink-850 ${e.level === 'error' ? 'bg-red-400' : e.level === 'warning' ? 'bg-amber-400' : 'bg-brand-400'}`} />
                  <div className="flex flex-wrap items-center gap-2"><Badge tone="violet">{e.event_type}</Badge>{e.environment && <Badge tone={e.environment === 'insecure' ? 'red' : 'cyan'}>{e.environment}</Badge>}<span className="text-xs text-ink-400" title={dateTime(e.timestamp)}>{relative(e.timestamp)} · {e.actor}</span></div>
                  <p className="mt-1 text-sm text-ink-100">{e.message}</p>
                </li>
              ))}
              {events.data.items.length === 0 && <p className="text-sm text-ink-400">No activity matches these filters.</p>}
            </ol>
            <div className="mt-4"><Pagination page={events.data.page} pages={events.data.pages} total={events.data.total} onChange={setPage} /></div>
          </>
        )}
      </Card>
      <Modal open={!!coll} onClose={() => setColl(null)} size="xl" title={`${coll} · latest documents`}>
        {docs.loading ? <SkeletonRows rows={6} /> : <CodeBlock code={JSON.stringify(docs.data?.items ?? [], null, 2)} language="json" maxHeight="max-h-[65vh]" />}
        <p className="mt-2 text-[11px] text-ink-400">Large output fields (stdout/stderr, vulnerability lists) are omitted. No Secret values or registry credentials are ever stored.</p>
      </Modal>
    </>
  )
}
