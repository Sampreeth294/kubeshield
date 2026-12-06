import { Cpu, Lock, ShieldCheck } from 'lucide-react'
import { Badge } from '@/components/common/Badge'
import { Button } from '@/components/common/Button'
import { Card } from '@/components/common/Card'
import { ErrorState, NotConfigured, SkeletonRows } from '@/components/common/Feedback'
import { CodeBlock, KeyValue, PageHeader } from '@/components/common/Misc'
import { Tabs } from '@/components/common/Tabs'
import { CheckIcon } from '@/components/security/CheckList'
import { LiveTerminal } from '@/components/terminal/LiveTerminal'
import { useAppStore } from '@/context/appStore'
import { useApi } from '@/hooks/useApi'
import { useLatestJob } from '@/hooks/useJobWatcher'
import { useOperation } from '@/hooks/useOperation'
import { securityService } from '@/services/securityService'
import { cn } from '@/utils/format'

const fmt = (v: unknown) => (v === null || v === undefined ? 'not set' : JSON.stringify(v))

export default function SecurityContext() {
  const env = useAppStore((s) => s.environment)
  const setEnv = useAppStore((s) => s.setEnvironment)
  const { data, error, status } = useApi(() => securityService.securityContext(env), [env])
  const { startJob, pending } = useOperation()
  const job = useLatestJob((j) => j.kind === 'security_context.change')

  return (
    <>
      <PageHeader eyebrow="Secure" title="SecurityContext" description="Each setting is read from the live Deployment and then verified inside the running container through the app's /security endpoint (UID, NoNewPrivs, CapEff, Seccomp, writable root filesystem)."
        actions={<>
          <Tabs tabs={[{ id: 'insecure', label: 'Insecure' }, { id: 'hardened', label: 'Hardened' }]} value={env} onChange={setEnv} />
          <Button variant="primary" icon={<ShieldCheck className="h-4 w-4" />} loading={pending === 'sc'} onClick={() => startJob('sc', () => securityService.applySecurityContext())}>Apply hardening</Button>
        </>} />
      {error && <ErrorState error={error} status={status} />}
      {!data && !error && <SkeletonRows rows={6} />}
      {data && !data.deployed && <NotConfigured title={`Nothing deployed in ${data.namespace}`}>Deploy the {env} environment from the Kubernetes page.</NotConfigured>}
      {data && (
        <>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {data.cards.map((c: { setting: string; current: unknown; recommended: unknown; explanation: string; runtime_observed: unknown; runtime_matches: boolean | null; status: string }) => (
              <div key={c.setting} className={cn('card p-4 transition hover:-translate-y-0.5', c.status === 'pass' ? 'border-emerald-500/25' : c.status === 'fail' ? 'border-red-500/25' : '')}>
                <div className="flex items-start justify-between gap-2"><p className="font-mono text-sm text-white">{c.setting}</p><CheckIcon status={c.status} className="h-5 w-5" /></div>
                <p className="mt-2 text-xs text-ink-400">{c.explanation}</p>
                <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-lg bg-ink-950 p-2"><p className="label text-[9px]">Current</p><p className={cn('mt-0.5 font-mono', c.status === 'pass' ? 'text-emerald-300' : 'text-red-300')}>{fmt(c.current)}</p></div>
                  <div className="rounded-lg bg-ink-950 p-2"><p className="label text-[9px]">Recommended</p><p className="mt-0.5 font-mono text-ink-200">{fmt(c.recommended)}</p></div>
                </div>
                <p className="mt-2 text-[11px] text-ink-400">Runtime: {c.runtime_observed === null || c.runtime_observed === undefined ? 'not observable' : <span className={c.runtime_matches ? 'text-emerald-300' : 'text-red-300'}>{fmt(c.runtime_observed)}</span>}</p>
              </div>
            ))}
          </div>
          <div className="grid gap-6 lg:grid-cols-3">
            <Card title="Observed inside the container" icon={<Cpu className="h-4 w-4" />}>
              {data.runtime ? (
                <KeyValue items={[
                  ['UID / GID', `${data.runtime.uid} / ${data.runtime.gid}`],
                  ['Running as root', <Badge tone={data.runtime.running_as_root ? 'red' : 'green'}>{String(data.runtime.running_as_root)}</Badge>],
                  ['Root FS writable', <Badge tone={data.runtime.root_filesystem_writable ? 'red' : 'green'}>{String(data.runtime.root_filesystem_writable)}</Badge>],
                  ['/tmp writable', String(data.runtime.tmp_writable)],
                  ['NoNewPrivs', <Badge tone={data.runtime.no_new_privs ? 'green' : 'red'}>{String(data.runtime.no_new_privs)}</Badge>],
                  ['Seccomp', data.runtime.seccomp],
                  ['CapEff', <code className="text-xs">{data.runtime.effective_capabilities}</code>],
                  ['Secret files mounted', data.runtime.secret_files_mounted.join(', ') || 'none'],
                ]} />
              ) : <p className="text-sm text-ink-400">{data.runtime_error ?? 'Runtime facts unavailable'}</p>}
              <p className="mt-3 break-all font-mono text-[11px] text-ink-400">$ {data.verification_command}</p>
            </Card>
            <Card title="Live pod / container securityContext" icon={<Lock className="h-4 w-4" />} className="lg:col-span-2">
              <div className="grid gap-3 md:grid-cols-2">
                <CodeBlock language="pod.securityContext" code={JSON.stringify(data.pod_security_context ?? {}, null, 2)} maxHeight="max-h-72" />
                <CodeBlock language="container.securityContext" code={JSON.stringify(data.container_security_context ?? {}, null, 2)} maxHeight="max-h-72" />
              </div>
            </Card>
          </div>
          <div className="grid gap-6 lg:grid-cols-2">
            <Card title="Before: kubernetes/insecure/30-deployment.yaml"><CodeBlock code={data.yaml.insecure} language="yaml" /></Card>
            <Card title="After: kubernetes/hardened/30-deployment.yaml"><CodeBlock code={data.yaml.hardened} language="yaml" /></Card>
          </div>
        </>
      )}
      <Card title="harden_security_context.yml execution"><LiveTerminal jobId={job?.summary.id} height="h-72" /></Card>
    </>
  )
}
