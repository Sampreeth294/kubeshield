import { CheckCircle2, CircleHelp, ListChecks, ShieldCheck, XCircle } from 'lucide-react'
import { useState } from 'react'
import { PlaybookCard } from '@/components/automation/PlaybookCard'
import { TaskTimeline } from '@/components/automation/TaskTimeline'
import { Badge, StatusBadge } from '@/components/common/Badge'
import { Button } from '@/components/common/Button'
import { Card } from '@/components/common/Card'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { ErrorState, SkeletonRows } from '@/components/common/Feedback'
import { CodeBlock, PageHeader } from '@/components/common/Misc'
import { Modal } from '@/components/common/Modal'
import { Pagination } from '@/components/tables/Pagination'
import { LiveTerminal } from '@/components/terminal/LiveTerminal'
import { useAppStore } from '@/context/appStore'
import { useApi } from '@/hooks/useApi'
import { useLatestJob } from '@/hooks/useJobWatcher'
import { useOperation } from '@/hooks/useOperation'
import { ansibleService, type Playbook } from '@/services/ansibleService'
import { dateTime, duration } from '@/utils/format'

const NO_LINES: never[] = []
const STEPS = ['Security checks', 'Hardening playbooks', 'Apply Kubernetes config', 'Verification', 'Security report']

export default function Ansible() {
  const playbooks = useApi(() => ansibleService.playbooks(), [])
  const [page, setPage] = useState(1)
  const executions = useApi(() => ansibleService.executions({ page, page_size: 10 }), [page])
  const verification = useApi(() => ansibleService.verification(), [])
  const { startJob, pending } = useOperation()
  const [view, setView] = useState<Playbook | null>(null)
  const [detailId, setDetailId] = useState<string | null>(null)
  const [confirm, setConfirm] = useState<string | null>(null)
  const detail = useApi(() => (detailId ? ansibleService.execution(detailId) : Promise.resolve(null)), [detailId])
  const job = useLatestJob((j) => j.kind.startsWith('ansible') || ['rbac.change', 'secrets.change', 'security_context.change'].includes(j.kind))
  const lines = useAppStore((s) => (job ? s.jobs[job.summary.id]?.lines ?? NO_LINES : NO_LINES))
  const isWorkflow = job?.summary.kind === 'ansible.workflow'
  const stepIdx = isWorkflow ? Math.max(...lines.map((l) => (l.line.startsWith('==> STEP 1') ? 0 : l.line.startsWith('==> STEP 2-3') ? 2 : l.line.startsWith('==> STEP 4') ? 3 : l.line.startsWith('==> STEP 5') ? 4 : -1)), -1) : -1
  const result = job?.summary.result as { before?: { hardened: { score: number } }; after?: { score: number; passed: number; total: number }; remaining_issues?: string[]; report?: { report_id: string } } | null

  return (
    <>
      <PageHeader eyebrow="Automate" title="Ansible Automation" description="Idempotent playbooks harden the lab through the Kubernetes API (kubernetes.core.k8s) and verify every change. Each run is recorded in MongoDB." />

      <section className="card relative overflow-hidden p-6">
        <div className="pointer-events-none absolute -right-20 -top-20 h-64 w-64 rounded-full bg-brand-500/15 blur-3xl" />
        <div className="relative flex flex-wrap items-center justify-between gap-6">
          <div className="max-w-2xl">
            <p className="label text-accent-400">Primary action</p>
            <h2 className="mt-1 text-xl font-semibold text-white">Harden environment</h2>
            <p className="mt-1 text-sm text-ink-300">Runs the pre-hardening audit, all 8 playbooks in order, a live NetworkPolicy probe and post-audit, then generates a PDF/JSON report. Success is reported only if <code>verify_security.yml</code> passes.</p>
            <ol className="mt-4 flex flex-wrap gap-2">
              {STEPS.map((s, i) => (
                <li key={s} className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] ${i < stepIdx || (job?.summary.status === 'succeeded' && isWorkflow) ? 'border-emerald-500/40 text-emerald-300' : i === stepIdx && job?.summary.status === 'running' ? 'border-accent-400/60 text-accent-400' : i === stepIdx && job?.summary.status === 'failed' ? 'border-red-500/50 text-red-300' : 'border-ink-700 text-ink-400'}`}>
                  <span className="font-semibold">{i + 1}</span>{s}
                </li>
              ))}
            </ol>
          </div>
          <Button size="lg" variant="primary" className="px-8 py-3.5 text-base" icon={<ShieldCheck className="h-5 w-5" />} loading={pending === 'harden'} onClick={() => setConfirm('HARDEN')}>HARDEN ENVIRONMENT</Button>
        </div>
      </section>

      <div className="grid gap-6 xl:grid-cols-3">
        <Card title="Live execution log" subtitle={job ? `${job.summary.title} · started ${dateTime(job.summary.created_at)}` : 'Waiting for an execution'} className="xl:col-span-2">
          <LiveTerminal jobId={job?.summary.id} height="h-[30rem]" />
        </Card>
        <Card title="Tasks" icon={<ListChecks className="h-4 w-4" />}>
          <TaskTimeline lines={lines} finished={job?.summary.status !== 'running'} />
          {isWorkflow && result?.after && (
            <div className="mt-4 rounded-xl border border-ink-700 p-3 text-sm">
              <p className="label mb-1">Verification results</p>
              <p>Hardened score {result.before?.hardened.score} → <b className="text-accent-400">{result.after.score}</b> ({result.after.passed}/{result.after.total} checks)</p>
              {!!result.remaining_issues?.length && <p className="mt-1 text-xs text-amber-300">Not passing: {result.remaining_issues.join(', ')}</p>}
              {result.report && <p className="mt-1 text-xs text-ink-400">Report {result.report.report_id}</p>}
            </div>
          )}
        </Card>
      </div>

      <Card title="Playbooks" subtitle="ansible/playbooks">
        {playbooks.error ? <ErrorState error={playbooks.error} /> : !playbooks.data ? <SkeletonRows /> : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {playbooks.data.filter((p) => p.order).map((pb) => (
              <PlaybookCard key={pb.name} pb={pb} loading={pending === pb.name} onView={() => setView(pb)} onRun={() => setConfirm(pb.name)} />
            ))}
          </div>
        )}
      </Card>

      <div className="grid gap-6 xl:grid-cols-3">
        <Card title="Execution history" subtitle="ansible_executions collection" className="xl:col-span-2">
          {executions.error ? <ErrorState error={executions.error} status={executions.status} /> : (
            <div className="space-y-3">
              <div className="overflow-x-auto rounded-xl border border-ink-700/70">
                <table className="w-full min-w-[620px] text-sm">
                  <thead className="bg-ink-900/80 text-left text-[11px] uppercase tracking-wider text-ink-400"><tr><th className="px-3 py-2">Playbook</th><th>Status</th><th>Started</th><th>Duration</th><th>ok / changed / failed</th></tr></thead>
                  <tbody className="divide-y divide-ink-800">
                    {executions.data?.items.map((e) => (
                      <tr key={e.id} className="cursor-pointer hover:bg-ink-800/50" onClick={() => setDetailId(e.id)}>
                        <td className="px-3 py-2 font-mono text-xs">{e.playbook_name}</td><td><StatusBadge status={e.status} /></td>
                        <td className="text-xs">{dateTime(e.started_at)}</td><td className="text-xs">{duration(e.duration_s ? e.duration_s * 1000 : null)}</td>
                        <td className="font-mono text-xs">{e.recap ? `${e.recap.ok} / ${e.recap.changed} / ${e.recap.failed}` : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {executions.data?.items.length === 0 && <p className="p-6 text-center text-sm text-ink-400">No executions recorded yet.</p>}
              </div>
              {executions.data && <Pagination page={executions.data.page} pages={executions.data.pages} total={executions.data.total} onChange={setPage} />}
            </div>
          )}
        </Card>
        <Card title="Last verify_security.yml" subtitle="reports/verify_security_latest.json">
          {verification.data?.checks ? (
            <ul className="space-y-1.5">
              {verification.data.checks.map((c: { id: string; title: string; status: string }) => (
                <li key={c.id} className="flex items-center gap-2 text-xs">
                  {c.status === 'pass' ? <CheckCircle2 className="h-4 w-4 text-emerald-400" /> : c.status === 'fail' ? <XCircle className="h-4 w-4 text-red-400" /> : <CircleHelp className="h-4 w-4 text-amber-300" />}
                  <span className="font-mono text-ink-400">{c.id}</span><span className="truncate">{c.title}</span>
                </li>
              ))}
              <li className="pt-2 text-xs text-ink-300">{verification.data.summary.passed}/{verification.data.summary.total} passed · {verification.data.summary.failed} failed · {verification.data.summary.unknown} unknown</li>
            </ul>
          ) : <p className="text-sm text-ink-400">verify_security.yml has not run yet.</p>}
        </Card>
      </div>

      <Modal open={!!view} onClose={() => setView(null)} size="lg" title={view?.name ?? ''}>{view && <CodeBlock code={view.content} language="yaml" maxHeight="max-h-[65vh]" />}</Modal>
      <Modal open={!!detailId} onClose={() => setDetailId(null)} size="xl" title={detail.data ? `${detail.data.playbook_name} · ${dateTime(detail.data.started_at)}` : 'Execution'}>
        {detail.data && (
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="space-y-1.5">
              <p className="label">Tasks ({detail.data.tasks.length})</p>
              {detail.data.tasks.map((t: { name: string; status: string; messages: string[] }, i: number) => (
                <div key={i} className="rounded-lg border border-ink-800 px-2.5 py-1.5 text-xs">
                  <div className="flex justify-between gap-2"><span className="truncate">{t.name}</span><Badge tone={t.status === 'failed' ? 'red' : t.status === 'changed' ? 'amber' : t.status === 'ok' ? 'green' : 'gray'}>{t.status}</Badge></div>
                  {t.messages.map((m, j) => <p key={j} className="mt-1 truncate font-mono text-[10px] text-ink-400">{m}</p>)}
                </div>
              ))}
            </div>
            <CodeBlock code={detail.data.stdout || '(empty)'} language="stdout" maxHeight="max-h-[65vh]" />
          </div>
        )}
      </Modal>
      <ConfirmDialog open={!!confirm} onClose={() => setConfirm(null)}
        title={confirm === 'HARDEN' ? 'Harden environment' : `Execute ${confirm}`}
        requireText={confirm === 'HARDEN' ? 'HARDEN' : undefined}
        message={confirm === 'HARDEN'
          ? 'This changes the kubeshield-hardened namespace in the KubeShield Minikube profile (namespaces, RBAC, Secret, Deployment, NetworkPolicies, quotas) and rebuilds the hardened image. Host Docker daemon settings are not modified.'
          : `Runs ansible-playbook ${confirm} against the KubeShield Minikube profile. Playbooks are idempotent: re-running only changes what drifted.`}
        confirmLabel="Execute"
        onConfirm={() => {
          const c = confirm!
          setConfirm(null)
          if (c === 'HARDEN') startJob('harden', () => ansibleService.harden())
          else startJob(c, () => ansibleService.run(c))
        }} />
    </>
  )
}
