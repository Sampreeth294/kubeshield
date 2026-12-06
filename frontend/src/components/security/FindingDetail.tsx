import { ExternalLink } from 'lucide-react'
import type { Finding } from '@/types'
import { dateTime } from '@/utils/format'
import { Badge, SeverityBadge, StatusBadge } from '../common/Badge'
import { KeyValue } from '../common/Misc'
import { Modal } from '../common/Modal'

export function FindingDetail({ finding, onClose }: { finding: Finding | null; onClose: () => void }) {
  return (
    <Modal open={!!finding} onClose={onClose} size="lg" title={finding ? `${finding.rule_id} · ${finding.title}` : ''}>
      {finding && (
        <div className="space-y-5 text-sm">
          <div className="flex flex-wrap gap-2"><SeverityBadge severity={finding.severity} /><StatusBadge status={finding.status} /><Badge tone="violet">{finding.kind}</Badge><Badge>{finding.source}</Badge><Badge tone={finding.environment === 'insecure' ? 'red' : 'cyan'}>{finding.environment}</Badge></div>
          <div><p className="label mb-1">Description</p><p className="text-ink-200">{finding.description || '—'}</p></div>
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-4">
            <p className="label mb-1 text-emerald-300">Remediation</p>
            <p className="text-ink-100">{finding.recommendation || 'No specific remediation provided by the scanner.'}</p>
            {finding.package && <p className="mt-2 font-mono text-xs text-ink-300">{finding.package} {finding.installed_version} → {finding.fixed_version || 'no fix released yet'}</p>}
          </div>
          <KeyValue items={[['Resource', <code className="text-xs">{finding.resource}</code>], ['Category', finding.category], ['Scope', finding.scope], ['First detected', dateTime(finding.detected_at)], ['Last seen', dateTime(finding.last_seen_at)], ['Fingerprint', <code className="text-[11px]">{finding.fingerprint}</code>]]} />
          {!!finding.references?.length && (
            <div><p className="label mb-1">References</p>{finding.references.map((r) => <a key={r} href={r} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-xs text-brand-400 hover:underline">{r}<ExternalLink className="h-3 w-3" /></a>)}</div>
          )}
        </div>
      )}
    </Modal>
  )
}
