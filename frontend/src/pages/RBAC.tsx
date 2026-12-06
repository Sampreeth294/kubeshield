import { CheckCircle2, CircleHelp, PlayCircle, ShieldCheck, XCircle } from 'lucide-react'
import { Badge } from '@/components/common/Badge'
import { Button } from '@/components/common/Button'
import { Card } from '@/components/common/Card'
import { ErrorState, NotConfigured, SkeletonRows } from '@/components/common/Feedback'
import { CodeBlock, PageHeader } from '@/components/common/Misc'
import { Tabs } from '@/components/common/Tabs'
import { LiveTerminal } from '@/components/terminal/LiveTerminal'
import { useAppStore } from '@/context/appStore'
import { useApi } from '@/hooks/useApi'
import { useLatestJob } from '@/hooks/useJobWatcher'
import { useOperation } from '@/hooks/useOperation'
import { securityService } from '@/services/securityService'

function Answer({ a, good }: { a: string; good: boolean }) {
  if (a === 'unknown') return <span className="inline-flex items-center gap-1 text-amber-300"><CircleHelp className="h-4 w-4" />unknown</span>
  return <span className={`inline-flex items-center gap-1 font-medium ${good ? 'text-emerald-300' : 'text-red-300'}`}>{good ? <CheckCircle2 className="h-4 w-4" /> : <XCircle className="h-4 w-4" />}{a}</span>
}

export default function RBAC() {
  const env = useAppStore((s) => s.environment)
  const setEnv = useAppStore((s) => s.setEnvironment)
  const view = useApi(() => securityService.rbac(env), [env])
  const insecurePerm = useApi(() => securityService.permissions('insecure'), [])
  const hardenedPerm = useApi(() => securityService.permissions('hardened'), [])
  const manifests = useApi(() => securityService.rbacManifests(), [])
  const { startJob, pending } = useOperation()
  const job = useLatestJob((j) => j.kind === 'rbac.change')
  const expected = (verb: string, resource: string) => verb === 'get' && resource === 'configmaps' ? 'yes' : 'no'

  return (
    <>
      <PageHeader eyebrow="Secure" title="RBAC Management" description="Role-Based Access Control decides what the application's ServiceAccount may do. The insecure Role grants every verb on every resource in its namespace; the hardened Role can only read one ConfigMap."
        actions={<Button variant="primary" icon={<ShieldCheck className="h-4 w-4" />} loading={pending === 'rbac'} onClick={() => startJob('rbac', () => securityService.applyRbac())}>Apply least-privilege RBAC</Button>} />

      <Card title="Permission testing" subtitle="kubectl auth can-i … --as system:serviceaccount:<ns>:kubeshield-app (live)">
        {insecurePerm.error && <ErrorState error={insecurePerm.error} status={insecurePerm.status} />}
        {!insecurePerm.data && !insecurePerm.error ? <SkeletonRows rows={6} /> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead className="text-left text-[11px] uppercase tracking-wider text-ink-400"><tr><th className="py-2">Verb</th><th>Resource</th><th className="text-red-300">Insecure SA</th><th className="text-accent-400">Hardened SA</th><th>Least privilege expects</th></tr></thead>
              <tbody className="divide-y divide-ink-800">
                {insecurePerm.data?.matrix.map((row: { verb: string; resource: string; allowed: string }, i: number) => {
                  const h = hardenedPerm.data?.matrix[i]
                  const exp = expected(row.verb, row.resource)
                  return (
                    <tr key={`${row.verb}-${row.resource}`}>
                      <td className="py-2.5 font-mono text-xs">{row.verb}</td><td className="font-mono text-xs">{row.resource}</td>
                      <td><Answer a={row.allowed} good={row.allowed === exp} /></td>
                      <td>{h ? <Answer a={h.allowed} good={h.allowed === exp} /> : '—'}</td>
                      <td className="text-xs text-ink-400">{exp}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            <p className="mt-3 font-mono text-[11px] text-ink-400">$ {hardenedPerm.data?.command}</p>
          </div>
        )}
      </Card>

      <Card title="Cluster RBAC objects" actions={<Tabs tabs={[{ id: 'insecure', label: 'Insecure' }, { id: 'hardened', label: 'Hardened' }]} value={env} onChange={setEnv} />}>
        {view.error ? <ErrorState error={view.error} status={view.status} /> : !view.data ? <SkeletonRows /> : !view.data.available ? <NotConfigured title={`${view.data.namespace} is not available`}>Start Minikube and deploy the environment.</NotConfigured> : (
          <div className="grid gap-5 lg:grid-cols-3">
            <div><p className="label mb-2">Roles</p>
              {view.data.roles.map((r: { name: string; wildcard: boolean; rules: { apiGroups: string[]; resources: string[]; verbs: string[]; resourceNames?: string[] }[] }) => (
                <div key={r.name} className="mb-3 rounded-xl border border-ink-700 p-3">
                  <div className="flex items-center justify-between"><span className="font-mono text-sm">{r.name}</span>{r.wildcard ? <Badge tone="red">wildcard</Badge> : <Badge tone="green">scoped</Badge>}</div>
                  {r.rules.map((rule, i) => (
                    <div key={i} className="mt-2 rounded-lg bg-ink-950 p-2 font-mono text-[11px] text-ink-300">
                      <div>apiGroups: [{rule.apiGroups?.map((g) => `"${g}"`).join(', ')}]</div><div>resources: [{rule.resources?.join(', ')}]</div>
                      {rule.resourceNames && <div>resourceNames: [{rule.resourceNames.join(', ')}]</div>}<div>verbs: [{rule.verbs?.join(', ')}]</div>
                    </div>
                  ))}
                </div>
              ))}
            </div>
            <div><p className="label mb-2">RoleBindings</p>
              {view.data.role_bindings.map((b: { name: string; role: string; subjects: { kind: string; name: string }[] }) => (
                <div key={b.name} className="mb-3 rounded-xl border border-ink-700 p-3 text-sm">
                  <p className="font-mono">{b.name}</p><p className="mt-1 text-xs text-ink-400">role → {b.role}</p>
                  {b.subjects.map((s) => <p key={s.name} className="text-xs text-ink-300">{s.kind}: {s.name}</p>)}
                </div>
              ))}
            </div>
            <div><p className="label mb-2">ServiceAccounts</p>
              {view.data.service_accounts.map((s: { name: string; automount_token: boolean }) => (
                <div key={s.name} className="mb-2 flex items-center justify-between rounded-xl border border-ink-700 p-3 text-sm">
                  <span className="font-mono">{s.name}</span><Badge tone={s.automount_token ? 'amber' : 'green'}>token automount {s.automount_token ? 'on' : 'off'}</Badge>
                </div>
              ))}
            </div>
          </div>
        )}
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Insecure: kubernetes/insecure/10-rbac.yaml">{manifests.data && <CodeBlock code={manifests.data.insecure} language="yaml" />}</Card>
        <Card title="Hardened: kubernetes/rbac/hardened-rbac.yaml">{manifests.data && <CodeBlock code={manifests.data.hardened} language="yaml" />}</Card>
      </div>
      <Card title="configure_rbac.yml execution" icon={<PlayCircle className="h-4 w-4" />}><LiveTerminal jobId={job?.summary.id} height="h-72" /></Card>
    </>
  )
}
