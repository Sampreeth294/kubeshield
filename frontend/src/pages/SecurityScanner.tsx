import { Play, Search, ShieldQuestion } from 'lucide-react'
import { useState } from 'react'
import { Badge, SeverityBadge, StatusBadge } from '@/components/common/Badge'
import { Button } from '@/components/common/Button'
import { Card } from '@/components/common/Card'
import { ErrorState, SkeletonRows } from '@/components/common/Feedback'
import { PageHeader, Select } from '@/components/common/Misc'
import { Tabs } from '@/components/common/Tabs'
import { FindingDetail } from '@/components/security/FindingDetail'
import { Pagination } from '@/components/tables/Pagination'
import { LiveTerminal } from '@/components/terminal/LiveTerminal'
import { useAppStore } from '@/context/appStore'
import { useApi } from '@/hooks/useApi'
import { useLatestJob } from '@/hooks/useJobWatcher'
import { useOperation } from '@/hooks/useOperation'
import { securityService } from '@/services/securityService'
import type { Finding, LabEnv } from '@/types'
import { cn, relative, SEVERITY_COLORS } from '@/utils/format'

type ScanType = 'image' | 'config' | 'filesystem' | 'audit'

export default function SecurityScanner() {
  const env = useAppStore((s) => s.environment)
  const targets = useApi(() => securityService.targets(), [])
  const [scanType, setScanType] = useState<ScanType>('image')
  const [target, setTarget] = useState<string>(env)
  const [filters, setFilters] = useState({ environment: '', severity: '', kind: '', status: 'open', q: '' })
  const [page, setPage] = useState(1)
  const [histPage, setHistPage] = useState(1)
  const [selected, setSelected] = useState<Finding | null>(null)
  const summary = useApi(() => securityService.findingsSummary(filters.environment || undefined), [filters.environment])
  const findings = useApi(() => securityService.findings({ ...Object.fromEntries(Object.entries(filters).filter(([, v]) => v)), page, page_size: 15 }), [JSON.stringify(filters), page])
  const history = useApi(() => securityService.history({ page: histPage, page_size: 8 }), [histPage])
  const { startJob, pending } = useOperation()
  const job = useLatestJob((j) => j.kind === 'scanner.scan' || j.kind === 'audit.run')
  const options = scanType === 'audit' ? targets.data?.audit : targets.data?.[scanType]

  const start = () => {
    if (scanType === 'audit') return startJob('scan', () => securityService.runAudit(target as LabEnv))
    return startJob('scan', () => securityService.scan(scanType, target))
  }
  const setFilter = (k: keyof typeof filters, v: string) => { setFilters((f) => ({ ...f, [k]: v })); setPage(1) }

  return (
    <>
      <PageHeader eyebrow="Secure" title="Security Scanner" description="Trivy finds image vulnerabilities, Dockerfile/Kubernetes misconfigurations and leaked secrets. The KubeShield audit engine checks the live cluster. Findings are de-duplicated by fingerprint in MongoDB." />

      <Card title="New scan">
        <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-1"><p className="label">Scan type</p>
            <Tabs value={scanType} onChange={(v) => { setScanType(v); setTarget(v === 'image' || v === 'audit' ? env : (targets.data?.[v]?.[0] ?? '')) }}
              tabs={[{ id: 'image', label: 'Docker image' }, { id: 'config', label: 'Dockerfile / K8s config' }, { id: 'filesystem', label: 'Filesystem' }, { id: 'audit', label: 'Live cluster audit' }]} />
          </div>
          <div className="space-y-1"><p className="label">Target</p>
            <Select ariaLabel="Scan target" value={target} onChange={setTarget} options={(options ?? []).map((t) => ({ value: t, label: scanType === 'image' ? `kubeshield:${t}` : t }))} />
          </div>
          <Button variant="primary" icon={<Play className="h-4 w-4" />} loading={pending === 'scan'} onClick={start} disabled={!target}>Start scan</Button>
        </div>
        <LiveTerminal className="mt-4" jobId={job?.summary.id} height="h-56" />
      </Card>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {(['critical', 'high', 'medium', 'low'] as const).map((s) => (
          <button key={s} onClick={() => setFilter('severity', filters.severity === s ? '' : s)}
            className={cn('card p-4 text-left transition hover:-translate-y-0.5', filters.severity === s && 'ring-2 ring-brand-500/60')}>
            <div className="flex items-center justify-between"><p className="label">{s}</p><span className="h-2 w-2 rounded-full" style={{ background: SEVERITY_COLORS[s] }} /></div>
            <p className="mt-2 text-3xl font-semibold text-white">{summary.data?.all?.[s] ?? '—'}</p>
            <p className="mt-1 text-[11px] text-ink-400">{summary.data ? `${summary.data.vulnerabilities[s]} vuln · ${summary.data.misconfigurations[s]} misconfig · ${summary.data.secrets[s]} secret` : ''}</p>
          </button>
        ))}
      </div>

      <Card title="Findings" subtitle="Click a row for remediation details">
        <div className="mb-3 flex flex-wrap gap-2">
          <div className="relative min-w-[14rem] flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
            <input className="input pl-9" placeholder="Search CVE, package, resource…" value={filters.q} onChange={(e) => setFilter('q', e.target.value)} />
          </div>
          <Select ariaLabel="Environment" value={filters.environment} onChange={(v) => setFilter('environment', v)} options={[{ value: '', label: 'All environments' }, { value: 'insecure', label: 'Insecure' }, { value: 'hardened', label: 'Hardened' }, { value: 'shared', label: 'Shared' }]} />
          <Select ariaLabel="Kind" value={filters.kind} onChange={(v) => setFilter('kind', v)} options={[{ value: '', label: 'All kinds' }, { value: 'vulnerability', label: 'Image vulnerabilities' }, { value: 'misconfiguration', label: 'Misconfigurations' }, { value: 'secret', label: 'Secrets' }]} />
          <Select ariaLabel="Status" value={filters.status} onChange={(v) => setFilter('status', v)} options={[{ value: 'open', label: 'Open' }, { value: 'resolved', label: 'Resolved' }, { value: '', label: 'Any status' }]} />
        </div>
        {findings.error ? <ErrorState error={findings.error} status={findings.status} /> : findings.loading && !findings.data ? <SkeletonRows rows={6} /> : (
          <div className="space-y-3">
            <div className="overflow-x-auto rounded-xl border border-ink-700/70">
              <table className="w-full min-w-[900px] text-sm">
                <thead className="bg-ink-900/80 text-left text-[11px] uppercase tracking-wider text-ink-400">
                  <tr>{['Finding ID', 'Resource', 'Category', 'Severity', 'Description', 'Recommendation', 'Status'].map((h) => <th key={h} className="px-3 py-2.5 font-medium">{h}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-ink-800">
                  {findings.data?.items.map((f) => (
                    <tr key={f.id} onClick={() => setSelected(f)} className="cursor-pointer hover:bg-ink-800/50">
                      <td className="px-3 py-2.5 font-mono text-xs">{f.rule_id}</td>
                      <td className="max-w-[12rem] truncate px-3 py-2.5 text-xs text-ink-300" title={f.resource}>{f.package ?? f.resource}</td>
                      <td className="px-3 py-2.5"><Badge tone="violet">{f.category.replace(/_/g, ' ')}</Badge></td>
                      <td className="px-3 py-2.5"><SeverityBadge severity={f.severity} /></td>
                      <td className="max-w-[18rem] truncate px-3 py-2.5 text-xs" title={f.title}>{f.title}</td>
                      <td className="max-w-[16rem] truncate px-3 py-2.5 text-xs text-ink-300" title={f.recommendation}>{f.recommendation}</td>
                      <td className="px-3 py-2.5"><StatusBadge status={f.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {findings.data?.items.length === 0 && <div className="flex flex-col items-center gap-2 py-10 text-sm text-ink-400"><ShieldQuestion className="h-6 w-6" />No findings match these filters.</div>}
            </div>
            {findings.data && <Pagination page={findings.data.page} pages={findings.data.pages} total={findings.data.total} onChange={setPage} />}
          </div>
        )}
      </Card>

      <Card title="Scan history" subtitle="scan_history collection">
        <div className="space-y-2">
          {history.data?.items.map((h) => (
            <div key={h.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-ink-800 px-3 py-2 text-sm">
              <div className="flex items-center gap-2"><Badge tone="blue">{h.scan_type}</Badge><Badge tone={h.environment === 'insecure' ? 'red' : h.environment === 'hardened' ? 'cyan' : 'gray'}>{h.environment}</Badge><span className="font-mono text-xs text-ink-300">{h.target ?? ''}</span></div>
              <div className="flex items-center gap-3 text-xs text-ink-400">
                {h.summary?.vulnerabilities && <span>vuln {h.summary.vulnerability_total}</span>}
                {h.summary?.misconfiguration_total !== undefined && <span>misconfig {h.summary.misconfiguration_total}</span>}
                {h.summary?.score !== undefined && <span>score {h.summary.score}</span>}
                {h.enforced !== undefined && <span>NetworkPolicy enforced: {String(h.enforced)}</span>}
                <span>{relative(h.scanned_at)}</span>
              </div>
            </div>
          ))}
          {history.data?.items.length === 0 && <p className="text-sm text-ink-400">No scans yet.</p>}
          {history.data && history.data.pages > 1 && <Pagination page={history.data.page} pages={history.data.pages} total={history.data.total} onChange={setHistPage} />}
        </div>
      </Card>
      <FindingDetail finding={selected} onClose={() => setSelected(null)} />
    </>
  )
}
