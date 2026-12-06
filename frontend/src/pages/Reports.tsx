import { Download, Eye, FilePlus2, FileJson, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Badge, StatusBadge } from '@/components/common/Badge'
import { Button } from '@/components/common/Button'
import { Card } from '@/components/common/Card'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { ErrorState, SkeletonRows } from '@/components/common/Feedback'
import { KeyValue, PageHeader } from '@/components/common/Misc'
import { Modal } from '@/components/common/Modal'
import { CheckList } from '@/components/security/CheckList'
import { Pagination } from '@/components/tables/Pagination'
import { LiveTerminal } from '@/components/terminal/LiveTerminal'
import { useApi } from '@/hooks/useApi'
import { useLatestJob } from '@/hooks/useJobWatcher'
import { useOperation } from '@/hooks/useOperation'
import { reportService } from '@/services/reportService'
import { dateTime } from '@/utils/format'

export default function Reports() {
  const [page, setPage] = useState(1)
  const list = useApi(() => reportService.list(page), [page])
  const [viewId, setViewId] = useState<string | null>(null)
  const [deleteId, setDeleteId] = useState<string | null>(null)
  const view = useApi(() => (viewId ? reportService.get(viewId) : Promise.resolve(null)), [viewId])
  const { startJob, call, pending } = useOperation()
  const job = useLatestJob((j) => j.kind === 'report.generated')
  const report = view.data?.content

  return (
    <>
      <PageHeader eyebrow="Report" title="Audit Reports" description="Each report re-runs the full comparison and bundles Docker image details, the Kubernetes environment, open findings, Ansible history and remediation guidance into a PDF and a JSON file."
        actions={<Button variant="primary" icon={<FilePlus2 className="h-4 w-4" />} loading={pending === 'gen'} onClick={() => startJob('gen', () => reportService.generate(), { openLog: false })}>Generate report</Button>} />
      {job?.summary.status === 'running' && <LiveTerminal jobId={job.summary.id} height="h-40" />}
      <Card title="Reports" subtitle="audit_reports collection">
        {list.error ? <ErrorState error={list.error} status={list.status} /> : !list.data ? <SkeletonRows /> : (
          <div className="space-y-3">
            <div className="overflow-x-auto rounded-xl border border-ink-700/70">
              <table className="w-full min-w-[820px] text-sm">
                <thead className="bg-ink-900/80 text-left text-[11px] uppercase tracking-wider text-ink-400"><tr><th className="px-3 py-2.5">Report name</th><th>Environment</th><th>Scan date</th><th>Security score</th><th>Findings</th><th>Status</th><th className="text-right pr-3">Actions</th></tr></thead>
                <tbody className="divide-y divide-ink-800">
                  {list.data.items.map((r) => (
                    <tr key={r.report_id} className="hover:bg-ink-800/40">
                      <td className="px-3 py-2.5"><p className="text-ink-100">{r.name}</p><p className="font-mono text-[11px] text-ink-400">{r.report_id}</p></td>
                      <td><span className="flex gap-1"><Badge tone="red">insecure</Badge><Badge tone="cyan">hardened</Badge></span></td>
                      <td className="text-xs">{dateTime(r.generated_at)}</td>
                      <td className="font-mono text-xs"><span className="text-red-300">{r.scores.insecure}</span> → <span className="text-accent-400">{r.scores.hardened}</span></td>
                      <td>{r.finding_count}</td>
                      <td><StatusBadge status={r.status} /></td>
                      <td className="pr-3">
                        <div className="flex justify-end gap-1">
                          <Button size="sm" variant="ghost" icon={<Eye className="h-3.5 w-3.5" />} onClick={() => setViewId(r.report_id)}>View</Button>
                          <a href={reportService.downloadUrl(r.report_id, 'pdf')}><Button size="sm" variant="ghost" icon={<Download className="h-3.5 w-3.5" />}>PDF</Button></a>
                          <a href={reportService.downloadUrl(r.report_id, 'json')}><Button size="sm" variant="ghost" icon={<FileJson className="h-3.5 w-3.5" />}>JSON</Button></a>
                          <Button size="sm" variant="ghost" icon={<Trash2 className="h-3.5 w-3.5 text-red-400" />} onClick={() => setDeleteId(r.report_id)} aria-label="Delete report" />
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {list.data.items.length === 0 && <p className="p-8 text-center text-sm text-ink-400">No reports yet. Generate one, or run HARDEN ENVIRONMENT (it creates a report at the end).</p>}
            </div>
            <Pagination page={list.data.page} pages={list.data.pages} total={list.data.total} onChange={setPage} />
          </div>
        )}
      </Card>

      <Modal open={!!viewId} onClose={() => setViewId(null)} size="xl" title={view.data?.meta?.name ?? 'Report'}>
        {view.loading ? <SkeletonRows rows={8} /> : report && (
          <div className="space-y-5">
            <div className="grid gap-4 md:grid-cols-3">
              <KeyValue items={[['Report ID', report.report_id], ['Generated', report.generated_at + ' UTC'], ['Project', report.data.project.name]]} />
              <KeyValue items={[['Insecure score', report.data.comparison.environments.insecure.score.score], ['Hardened score', report.data.comparison.environments.hardened.score.score], ['Improvement', `${report.data.comparison.score_delta} points`]]} />
              <KeyValue items={[['Minikube', `${report.data.kubernetes.minikube.profile} (${report.data.kubernetes.minikube.status})`], ['Kubernetes', report.data.kubernetes.version.server ?? '—'], ['Ansible runs', report.data.ansible_executions.length]]} />
            </div>
            <div className="grid gap-4 lg:grid-cols-2">
              <div><p className="label mb-2 text-red-300">Insecure checks</p><CheckList checks={report.data.comparison.environments.insecure.checks} /></div>
              <div><p className="label mb-2 text-accent-400">Hardened checks</p><CheckList checks={report.data.comparison.environments.hardened.checks} /></div>
            </div>
          </div>
        )}
      </Modal>
      <ConfirmDialog open={!!deleteId} danger title="Delete report" requireText={deleteId ?? ''} confirmLabel="Delete"
        message="Deletes the report metadata from MongoDB and its PDF/JSON files from the reports/ folder." onClose={() => setDeleteId(null)}
        onConfirm={async () => { const id = deleteId!; setDeleteId(null); await call('del', () => reportService.remove(id), `Report ${id} deleted`); list.reload() }} />
    </>
  )
}
