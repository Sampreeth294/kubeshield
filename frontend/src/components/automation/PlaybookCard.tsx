import { Eye, Play } from 'lucide-react'
import type { Playbook } from '@/services/ansibleService'
import { relative } from '@/utils/format'
import { Badge, StatusBadge } from '../common/Badge'
import { Button } from '../common/Button'

export function PlaybookCard({ pb, onRun, onView, loading }: { pb: Playbook; onRun: () => void; onView: () => void; loading: boolean }) {
  return (
    <div className="card flex flex-col gap-3 p-4 transition hover:-translate-y-0.5 hover:border-ink-600">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          {pb.order && <span className="flex h-6 w-6 items-center justify-center rounded-md bg-brand-500/15 text-[11px] font-semibold text-brand-400">{pb.order}</span>}
          <p className="font-mono text-sm text-white">{pb.name}</p>
        </div>
        {pb.last_run ? <StatusBadge status={pb.last_run.status} /> : <Badge>never run</Badge>}
      </div>
      <p className="line-clamp-3 min-h-[3rem] text-xs text-ink-300">{pb.description}</p>
      <div className="flex items-center justify-between text-[11px] text-ink-400">
        <span>{pb.tasks} tasks · env <Badge tone="cyan">{pb.environment}</Badge></span>
        <span>{pb.last_run ? `last ${relative(pb.last_run.started_at)}` : ''}</span>
      </div>
      <div className="flex gap-2">
        <Button size="sm" variant="ghost" icon={<Eye className="h-3.5 w-3.5" />} onClick={onView}>View</Button>
        <Button size="sm" variant="primary" className="flex-1" icon={<Play className="h-3.5 w-3.5" />} onClick={onRun} loading={loading}>Execute</Button>
      </div>
    </div>
  )
}
