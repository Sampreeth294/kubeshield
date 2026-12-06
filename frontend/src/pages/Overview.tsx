import { AlertTriangle, Boxes, Container, Hammer, Layers, Play, Radar, Rocket, ShieldAlert, ShieldCheck, Sparkles, Workflow } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Card } from '@/components/common/Card'
import { Button } from '@/components/common/Button'
import { StatusBadge } from '@/components/common/Badge'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { ErrorState, NotConfigured, SkeletonRows } from '@/components/common/Feedback'
import { Stat } from '@/components/common/Misc'
import { ScanHistoryChart, ScoreBars, ScoreHistory, SeverityDonut } from '@/components/charts/Charts'
import { IntegrationGrid } from '@/components/dashboard/IntegrationGrid'
import { useAppStore } from '@/context/appStore'
import { useApi } from '@/hooks/useApi'
import { useOperation } from '@/hooks/useOperation'
import { ansibleService } from '@/services/ansibleService'
import { dockerService } from '@/services/dockerService'
import { kubernetesService } from '@/services/kubernetesService'
import { securityService } from '@/services/securityService'
import { systemService } from '@/services/systemService'
import { relative } from '@/utils/format'

export default function Overview() {
  const env = useAppStore((s) => s.environment)
  const { data, error, status, loading, reload } = useApi(() => systemService.overview(), [], { interval: 20000 })
  const { startJob, pending } = useOperation()
  const [confirmHarden, setConfirmHarden] = useState(false)
  const m = data?.metrics

  const actions = [
    { key: 'build', label: `Build ${env} image`, icon: Hammer, run: () => startJob('build', () => dockerService.build(env)) },
    { key: 'scan', label: `Scan ${env} image`, icon: Radar, run: () => startJob('scan', () => securityService.scan('image', env)) },
    { key: 'minikube', label: 'Start Minikube', icon: Play, run: () => startJob('minikube', () => kubernetesService.start()) },
    { key: 'deploy-insecure', label: 'Deploy insecure env', icon: ShieldAlert, run: () => startJob('deploy-insecure', () => kubernetesService.deploy('insecure', 'local')) },
    { key: 'deploy-hardened', label: 'Deploy hardened env', icon: Rocket, run: () => startJob('deploy-hardened', () => kubernetesService.deploy('hardened', 'local')) },
    { key: 'harden', label: 'Run security hardening', icon: Workflow, run: () => setConfirmHarden(true), primary: true },
  ]

  return (
    <>
      <section className="card relative overflow-hidden p-6 lg:p-8">
        <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-brand-500/10 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-32 right-40 h-72 w-72 rounded-full bg-violet-500/10 blur-3xl" />
        <div className="relative flex flex-wrap items-center justify-between gap-6">
          <div>
            <p className="label flex items-center gap-1.5 text-accent-400"><Sparkles className="h-3 w-3" />DevSecOps control center</p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight text-white">Welcome to KubeShield</h1>
            <p className="mt-2 max-w-xl text-sm text-ink-300">Your centralized Kubernetes security hardening and DevSecOps control center.</p>
          </div>
          <div className="flex gap-2">
            <Link to="/comparison"><Button variant="secondary" icon={<Layers className="h-4 w-4" />}>Compare environments</Button></Link>
            <Button variant="primary" icon={<ShieldCheck className="h-4 w-4" />} onClick={() => setConfirmHarden(true)}>Harden environment</Button>
          </div>
        </div>
      </section>

      {error && <ErrorState error={error} status={status} onRetry={reload} />}
      {data?.database_error && <NotConfigured title="MongoDB unavailable – history, findings and charts cannot be loaded">{data.database_error}. Start it with <code>scripts/mongodb-start.sh</code>.</NotConfigured>}

      <IntegrationGrid data={data?.integrations} />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
        <Stat label="Running containers" value={m?.running_containers ?? '—'} icon={<Container className="h-4 w-4" />} />
        <Stat label="Kubernetes pods" value={m ? m.kubernetes_pods.insecure + m.kubernetes_pods.hardened : '—'} hint={m ? `${m.running_pods} running` : undefined} icon={<Boxes className="h-4 w-4" />} tone="cyan" />
        <Stat label="Docker images" value={m?.docker_images ?? '—'} hint="kubeshield repos" icon={<Layers className="h-4 w-4" />} tone="violet" />
        <Stat label="Open findings" value={m?.open_findings ?? '—'} icon={<AlertTriangle className="h-4 w-4" />} tone="amber" />
        <Stat label="Critical vulns" value={m?.critical_vulnerabilities ?? '—'} icon={<ShieldAlert className="h-4 w-4" />} tone="red" />
        <Stat label="Hardened pods" value={m?.hardened_running_pods ?? '—'} hint="running" icon={<ShieldCheck className="h-4 w-4" />} tone="green" />
        <Stat label="Latest score" value={m?.latest_score ? `${m.latest_score.hardened.score}` : '—'}
          hint={m?.latest_score ? `insecure ${m.latest_score.insecure.score}` : 'no comparison yet'} icon={<Sparkles className="h-4 w-4" />} tone="cyan" />
      </div>

      <Card title="Quick actions" subtitle="Each button starts a real backend operation with a live log">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
          {actions.map(({ key, label, icon: Icon, run, primary }) => (
            <button key={key} onClick={run} disabled={pending === key}
              className={`group flex flex-col items-start gap-3 rounded-xl border p-4 text-left transition hover:-translate-y-0.5 disabled:opacity-50 ${primary ? 'border-brand-500/50 bg-brand-500/10 hover:bg-brand-500/15' : 'border-ink-700 bg-ink-900/50 hover:border-ink-500'}`}>
              <Icon className={`h-5 w-5 ${primary ? 'text-brand-400' : 'text-ink-300 group-hover:text-accent-400'}`} />
              <span className="text-sm font-medium text-ink-100">{label}</span>
            </button>
          ))}
        </div>
      </Card>

      <div className="grid gap-6 xl:grid-cols-2">
        <Card title="Security score comparison" subtitle="Latest verified comparison (MongoDB)"><ScoreBars insecure={m?.latest_score?.insecure.score} hardened={m?.latest_score?.hardened.score} /></Card>
        <Card title="Vulnerability distribution" subtitle="Open findings by severity"><SeverityDonut counts={data?.findings_by_severity} /></Card>
        <Card title="Image scanning history" subtitle="Trivy results per scan"><ScanHistoryChart scans={data?.scan_history} /></Card>
        <Card title="Security improvement history" subtitle="Score per comparison run"><ScoreHistory points={data?.score_history} /></Card>
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <Card title="Recent activity" className="xl:col-span-2" actions={<Link to="/activity" className="text-xs text-brand-400 hover:underline">View all</Link>}>
          {loading && !data ? <SkeletonRows /> : (
            <ol className="relative space-y-3 border-l border-ink-700 pl-5">
              {(data?.recent_activity ?? []).map((e: { id: string; level: string; message: string; event_type: string; timestamp: string; actor: string }) => (
                <li key={e.id} className="relative">
                  <span className={`absolute -left-[25px] top-1.5 h-2.5 w-2.5 rounded-full ring-4 ring-ink-850 ${e.level === 'error' ? 'bg-red-400' : 'bg-brand-400'}`} />
                  <p className="text-sm text-ink-100">{e.message}</p>
                  <p className="text-xs text-ink-400">{e.event_type} · {e.actor} · {relative(e.timestamp)}</p>
                </li>
              ))}
              {data && !data.recent_activity.length && <p className="text-sm text-ink-400">No activity recorded yet.</p>}
            </ol>
          )}
        </Card>
        <Card title="Ansible automation" actions={<Link to="/ansible" className="text-xs text-brand-400 hover:underline">Open</Link>}>
          {data?.last_ansible_execution ? (
            <div className="space-y-2 text-sm">
              <div className="flex items-center justify-between"><span className="font-mono text-xs">{data.last_ansible_execution.playbook_name}</span><StatusBadge status={data.last_ansible_execution.status} /></div>
              <p className="text-xs text-ink-400">Started {relative(data.last_ansible_execution.started_at)}</p>
              {data.ansible_verify_report && (
                <div className="mt-3 rounded-lg border border-ink-700 p-3">
                  <p className="label mb-1">Last verify_security.yml</p>
                  <p className="text-sm">{data.ansible_verify_report.summary.passed}/{data.ansible_verify_report.summary.total} checks passed</p>
                </div>
              )}
            </div>
          ) : <p className="text-sm text-ink-400">No playbook has been executed yet.</p>}
        </Card>
      </div>

      <ConfirmDialog open={confirmHarden} onClose={() => setConfirmHarden(false)} title="Harden environment"
        message={<>This runs the security checks, all 8 Ansible playbooks against the <b>kubeshield</b> Minikube profile, independent verification and report generation. Success is only reported if verification passes.</>}
        confirmLabel="Start hardening" onConfirm={() => { setConfirmHarden(false); startJob('harden', () => ansibleService.harden()) }} />
    </>
  )
}
