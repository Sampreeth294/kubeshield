import { EyeOff, KeyRound, Lock, ShieldCheck } from 'lucide-react'
import { Badge, StatusBadge } from '@/components/common/Badge'
import { Button } from '@/components/common/Button'
import { Card } from '@/components/common/Card'
import { ErrorState, SkeletonRows } from '@/components/common/Feedback'
import { KeyValue, PageHeader } from '@/components/common/Misc'
import { Tabs } from '@/components/common/Tabs'
import { DataTable } from '@/components/tables/DataTable'
import { LiveTerminal } from '@/components/terminal/LiveTerminal'
import { useAppStore } from '@/context/appStore'
import { useApi } from '@/hooks/useApi'
import { useLatestJob } from '@/hooks/useJobWatcher'
import { useOperation } from '@/hooks/useOperation'
import { securityService } from '@/services/securityService'
import { dateTime } from '@/utils/format'

interface SecretRow { name: string; type: string; keys: string[]; created: string; mounted_by_app: boolean }

export default function Secrets() {
  const env = useAppStore((s) => s.environment)
  const setEnv = useAppStore((s) => s.setEnvironment)
  const { data, error, status } = useApi(() => securityService.secrets(env), [env])
  const { startJob, pending } = useOperation()
  const job = useLatestJob((j) => j.kind === 'secrets.change')

  return (
    <>
      <PageHeader eyebrow="Secure" title="Secrets Management" description={<>Only <b>metadata</b> is shown: names, types, key names, mounts and access. Secret values are never requested from Kubernetes, stored in MongoDB or sent to the browser.</>}
        actions={<>
          <Tabs tabs={[{ id: 'insecure', label: 'Insecure' }, { id: 'hardened', label: 'Hardened' }]} value={env} onChange={setEnv} />
          <Button variant="primary" icon={<KeyRound className="h-4 w-4" />} loading={pending === 'secrets'} onClick={() => startJob('secrets', () => securityService.configureSecrets())}>Create hardened Secret</Button>
        </>} />
      {error && <ErrorState error={error} status={status} />}
      {!data && !error ? <SkeletonRows rows={6} /> : data && (
        <>
          <div className="grid gap-3 md:grid-cols-4">
            <div className="card p-4"><p className="label">Secret objects</p><p className="mt-2 text-2xl font-semibold">{data.secrets.length}</p></div>
            <div className="card p-4"><p className="label">Plain-text env credentials</p><p className={`mt-2 text-2xl font-semibold ${data.literal_sensitive_env.length ? 'text-red-300' : 'text-emerald-300'}`}>{data.literal_sensitive_env.length}</p><p className="text-xs text-ink-400">{data.literal_sensitive_env.join(', ') || 'none'}</p></div>
            <div className="card p-4"><p className="label">Credentials in ConfigMaps</p><p className={`mt-2 text-2xl font-semibold ${Object.keys(data.configmap_secret_like_keys).length ? 'text-red-300' : 'text-emerald-300'}`}>{Object.values(data.configmap_secret_like_keys).flat().length}</p><p className="text-xs text-ink-400">{Object.entries(data.configmap_secret_like_keys).map(([k, v]) => `${k}: ${(v as string[]).join(', ')}`).join(' · ') || 'none'}</p></div>
            <div className="card p-4"><p className="label">App SA can read Secrets</p><div className="mt-2"><StatusBadge status={data.app_sa_can_read_secrets === 'no' ? 'pass' : data.app_sa_can_read_secrets === 'yes' ? 'fail' : 'unknown'} label={data.app_sa_can_read_secrets} /></div></div>
          </div>
          <Card title={`Secrets in ${data.namespace}`} subtitle="kubectl get secrets (key names only)">
            <DataTable<SecretRow> rows={data.secrets} rowKey={(s) => s.name} columns={[
              { key: 'name', header: 'Secret name', render: (s) => <span className="font-mono text-xs">{s.name}</span> },
              { key: 'namespace', header: 'Namespace', render: () => <span className="text-xs">{data.namespace}</span> },
              { key: 'type', header: 'Type', render: (s) => <Badge>{s.type}</Badge> },
              { key: 'keys', header: 'Keys (values hidden)', render: (s) => <span className="flex flex-wrap gap-1">{s.keys.map((k) => <Badge key={k} tone="violet" icon={<EyeOff className="h-3 w-3" />}>{k}</Badge>)}</span> },
              { key: 'created', header: 'Created', render: (s) => dateTime(s.created) },
              { key: 'mounted', header: 'Mounted by app', render: (s) => <StatusBadge status={s.mounted_by_app ? 'pass' : 'unknown'} label={s.mounted_by_app ? 'yes' : 'no'} /> },
            ]} empty={<p className="p-6 text-center text-sm text-ink-400">No Secret objects in this namespace{env === 'insecure' ? ' – the insecure app keeps its credentials in the image, the pod spec and a ConfigMap instead.' : '. Run “Create hardened Secret”.'}</p>} />
          </Card>
          <div className="grid gap-6 lg:grid-cols-2">
            <Card title="Access configuration" icon={<Lock className="h-4 w-4" />}>
              <KeyValue items={[
                ['secretKeyRef env vars', data.env_secret_refs.map((r: { env: string; secret: string; key: string }) => `${r.env} ← ${r.secret}/${r.key}`).join(', ') || 'none'],
                ['Secret volumes', data.secret_volumes.map((v: { secret: string; default_mode: string }) => `${v.secret} (mode ${v.default_mode ?? 'default'})`).join(', ') || 'none'],
                ['Mount paths', data.secret_mounts.map((m: { path: string; read_only: boolean }) => `${m.path}${m.read_only ? ' (read-only)' : ' (writable!)'}`).join(', ') || 'none'],
                ['Encryption at rest (etcd)', data.encryption_at_rest === null ? 'unknown' : data.encryption_at_rest ? <Badge tone="green">enabled</Badge> : <Badge tone="amber">not enabled (Minikube default)</Badge>],
              ]} />
            </Card>
            <Card title="Base64 is not encryption" icon={<ShieldCheck className="h-4 w-4" />}>
              <div className="space-y-3 text-sm text-ink-200">
                <p>{data.education.base64_vs_encryption}</p>
                <p><Badge tone="red">insecure</Badge> {data.education.insecure_pattern}</p>
                <p><Badge tone="cyan">hardened</Badge> {data.education.hardened_pattern}</p>
                <div className="rounded-lg bg-ink-950 p-3 font-mono text-[11px] text-ink-300">$ echo -n 'bGFiLXBhc3N3b3Jk' | base64 -d<br /><span className="text-amber-300">lab-password</span>  ← anyone can decode it</div>
              </div>
            </Card>
          </div>
        </>
      )}
      <Card title="configure_secrets.yml execution"><LiveTerminal jobId={job?.summary.id} height="h-72" /></Card>
    </>
  )
}
