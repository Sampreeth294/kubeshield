import { Network, Play, RefreshCw, Rocket, Square, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Badge, StatusBadge } from '@/components/common/Badge'
import { Button } from '@/components/common/Button'
import { Card } from '@/components/common/Card'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { ErrorState, NotConfigured } from '@/components/common/Feedback'
import { KeyValue, PageHeader, Select, Stat } from '@/components/common/Misc'
import { Tabs } from '@/components/common/Tabs'
import { ResourceViewer } from '@/components/kubernetes/ResourceViewer'
import { DataTable } from '@/components/tables/DataTable'
import { LiveTerminal } from '@/components/terminal/LiveTerminal'
import { useAppStore } from '@/context/appStore'
import { useApi } from '@/hooks/useApi'
import { useLatestJob } from '@/hooks/useJobWatcher'
import { useOperation } from '@/hooks/useOperation'
import { kubernetesService } from '@/services/kubernetesService'
import type { Pod } from '@/types'
import { dateTime, relative } from '@/utils/format'

interface NodeRow { name: string; ready: boolean; roles: string[]; kubelet_version: string; container_runtime: string; cpu: string; memory: string }
interface NsRow { name: string; status: string; pod_security: string | null; created: string }

type Tab = 'overview' | 'nodes' | 'pods' | 'deployments' | 'services' | 'namespaces' | 'events'

export default function Kubernetes() {
  const env = useAppStore((s) => s.environment)
  const setEnv = useAppStore((s) => s.setEnvironment)
  const ns = `kubeshield-${env}`
  const [tab, setTab] = useState<Tab>('overview')
  const [source, setSource] = useState<'local' | 'dockerhub'>('local')
  const [confirm, setConfirm] = useState<'stop' | 'delete' | null>(null)
  const [viewer, setViewer] = useState<{ kind: string; name: string; namespace: string } | null>(null)
  const cluster = useApi(() => kubernetesService.cluster(), [], { interval: 15000 })
  const available = cluster.data?.available
  const deployments = useApi(() => kubernetesService.deployments(ns), [ns, available], { enabled: !!available })
  const services = useApi(() => kubernetesService.services(ns), [ns, available], { enabled: !!available && tab === 'services' })
  const events = useApi(() => kubernetesService.events(ns), [ns, available], { enabled: !!available && (tab === 'events' || tab === 'overview') })
  const { startJob, pending } = useOperation()
  const job = useLatestJob((j) => j.kind.startsWith('kubernetes'))
  const mk = cluster.data?.minikube
  const pods: Pod[] = cluster.data?.pods?.[env] ?? []

  const podTable = (
    <DataTable rows={pods} rowKey={(p) => p.name} searchKeys={[(p) => p.name, (p) => p.status]} onRowClick={(p) => setViewer({ kind: 'pod', name: p.name, namespace: p.namespace })}
      columns={[
        { key: 'name', header: 'Pod', render: (p) => <span className="font-mono text-xs">{p.name}</span>, sortValue: (p) => p.name },
        { key: 'status', header: 'Status', render: (p) => <StatusBadge status={p.status} />, sortValue: (p) => p.status },
        { key: 'ready', header: 'Ready' },
        { key: 'images', header: 'Image', render: (p) => <span className="text-xs">{p.images.join(', ')}</span> },
        { key: 'namespace', header: 'Namespace', render: (p) => <span className="text-xs text-ink-300">{p.namespace}</span> },
        { key: 'restarts', header: 'Restarts', sortValue: (p) => p.restarts },
        { key: 'node', header: 'Node', render: (p) => <span className="text-xs">{p.node ?? '—'}</span> },
        { key: 'created', header: 'Created', render: (p) => <span className="text-xs" title={p.created}>{relative(p.created)}</span>, sortValue: (p) => p.created },
      ]} empty={<p className="p-6 text-center text-sm text-ink-400">No pods in {ns}. Deploy the {env} environment.</p>} />
  )

  return (
    <>
      <PageHeader eyebrow="Run" title="Kubernetes Cluster" description={<>Live resources from the Minikube profile <code className="text-ink-100">{mk?.profile ?? '…'}</code>. Every kubectl call is pinned to this context, so other clusters on your machine are never touched.</>}
        actions={<>
          <Button icon={<RefreshCw className="h-4 w-4" />} onClick={cluster.reload}>Refresh</Button>
          {mk?.status === 'running'
            ? <Button icon={<Square className="h-4 w-4" />} onClick={() => setConfirm('stop')} loading={pending === 'stop'}>Stop Minikube</Button>
            : <Button variant="primary" icon={<Play className="h-4 w-4" />} onClick={() => startJob('start', () => kubernetesService.start())} loading={pending === 'start'} disabled={mk?.status === 'not_installed'}>Start Minikube</Button>}
        </>} />

      {cluster.error && <ErrorState error={cluster.error} status={cluster.status} onRetry={cluster.reload} />}
      {mk?.status === 'not_installed' && <NotConfigured title="Minikube is not installed">Run <code>scripts/install-tools.sh</code> (see docs/INSTALL.md).</NotConfigured>}
      {mk && mk.status !== 'running' && mk.status !== 'not_installed' && <NotConfigured title={`Minikube profile "${mk.profile}" is ${mk.status}`}>Start it to see live resources. First start downloads the Kubernetes images and can take several minutes.</NotConfigured>}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Stat label="Cluster" value={mk ? <StatusBadge status={mk.status} /> : '—'} hint={`profile ${mk?.profile ?? '—'}`} />
        <Stat label="Kubernetes" value={cluster.data?.version?.server ?? '—'} tone="cyan" />
        <Stat label="Nodes" value={cluster.data?.summary?.nodes ?? '—'} tone="violet" />
        <Stat label="Namespaces" value={cluster.data?.summary?.namespaces ?? '—'} tone="violet" />
        <Stat label="Running pods" value={cluster.data?.summary?.running_pods ?? '—'} hint="lab namespaces" tone="green" />
        <Stat label="Failed pods" value={cluster.data?.summary?.failed_pods ?? '—'} tone="red" />
      </div>

      <Card title={<span className="flex items-center gap-2">Environment <Badge tone={env === 'insecure' ? 'red' : 'cyan'}>{ns}</Badge></span>}
        actions={<>
          <Tabs tabs={[{ id: 'insecure', label: 'Insecure environment' }, { id: 'hardened', label: 'Hardened environment' }]} value={env} onChange={setEnv} />
          <Select ariaLabel="Image source" value={source} onChange={(v) => setSource(v as 'local' | 'dockerhub')} options={[{ value: 'local', label: 'Local image (minikube image load)' }, { value: 'dockerhub', label: 'DockerHub image' }]} />
          <Button variant="primary" icon={<Rocket className="h-4 w-4" />} disabled={!available} loading={pending === `deploy-${env}`} onClick={() => startJob(`deploy-${env}`, () => kubernetesService.deploy(env, source))}>Deploy</Button>
          <Button variant="danger" icon={<Trash2 className="h-4 w-4" />} disabled={!available} onClick={() => setConfirm('delete')}>Delete</Button>
          {env === 'hardened' && <Button icon={<Network className="h-4 w-4" />} disabled={!available} loading={pending === 'np'} onClick={() => startJob('np', () => kubernetesService.verifyNetworkPolicy())}>Verify NetworkPolicy</Button>}
        </>}>
        <Tabs className="mb-4 w-fit" value={tab} onChange={setTab} tabs={[
          { id: 'overview', label: 'Overview' }, { id: 'nodes', label: 'Nodes', count: cluster.data?.nodes?.length }, { id: 'pods', label: 'Pods', count: pods.length },
          { id: 'deployments', label: 'Deployments' }, { id: 'services', label: 'Services' }, { id: 'namespaces', label: 'Namespaces' }, { id: 'events', label: 'Events' }]} />
        {tab === 'overview' && (
          <div className="grid gap-5 xl:grid-cols-2">
            <div className="space-y-3">
              <p className="label">Deployment</p>
              {(deployments.data ?? []).map((d) => (
                <div key={d.name} className="rounded-xl border border-ink-700 p-4">
                  <div className="flex items-center justify-between"><span className="font-mono text-sm">{d.name}</span><StatusBadge status={d.available ? 'running' : 'Pending'} label={`${d.ready_replicas ?? 0}/${d.replicas} ready`} /></div>
                  <KeyValue items={[['Image', d.images.join(', ')], ['Created', dateTime(d.created)]]} />
                  <Button size="sm" variant="ghost" className="mt-2" onClick={() => setViewer({ kind: 'deployment', name: d.name, namespace: ns })}>Inspect YAML</Button>
                </div>
              ))}
              {deployments.data?.length === 0 && <p className="text-sm text-ink-400">Nothing deployed in {ns}.</p>}
              {podTable}
            </div>
            <div><p className="label mb-3">Recent events</p>
              <ul className="max-h-[28rem] space-y-2 overflow-y-auto">
                {(events.data ?? []).slice(0, 25).map((e, i) => (
                  <li key={i} className="rounded-lg border border-ink-800 bg-ink-900/40 p-2.5 text-xs">
                    <div className="flex justify-between"><span className={e.type === 'Warning' ? 'text-amber-300' : 'text-ink-300'}>{e.reason} · {e.object}</span><span className="text-ink-500">{relative(e.last_seen)}</span></div>
                    <p className="mt-1 text-ink-200">{e.message}</p>
                  </li>
                ))}
                {events.data?.length === 0 && <p className="text-sm text-ink-400">No events.</p>}
              </ul>
            </div>
          </div>
        )}
        {tab === 'pods' && podTable}
        {tab === 'nodes' && <DataTable<NodeRow> rows={cluster.data?.nodes ?? []} rowKey={(n) => n.name} columns={[
          { key: 'name', header: 'Node' }, { key: 'ready', header: 'Ready', render: (n) => <StatusBadge status={n.ready ? 'running' : 'down'} label={n.ready ? 'Ready' : 'NotReady'} /> },
          { key: 'roles', header: 'Roles', render: (n) => n.roles.join(', ') || '—' }, { key: 'kubelet_version', header: 'Version' },
          { key: 'container_runtime', header: 'Runtime' }, { key: 'cpu', header: 'CPU' }, { key: 'memory', header: 'Memory' }]} />}
        {tab === 'deployments' && <DataTable rows={deployments.data ?? []} rowKey={(d) => d.name} onRowClick={(d) => setViewer({ kind: 'deployment', name: d.name, namespace: ns })} columns={[
          { key: 'name', header: 'Name' }, { key: 'ready', header: 'Ready', render: (d) => `${d.ready_replicas ?? 0}/${d.replicas}` },
          { key: 'available', header: 'Status', render: (d) => <StatusBadge status={d.available ? 'running' : 'Pending'} label={d.available ? 'Available' : 'Progressing'} /> },
          { key: 'images', header: 'Images', render: (d) => d.images.join(', ') }, { key: 'created', header: 'Created', render: (d) => relative(d.created) }]} />}
        {tab === 'services' && <DataTable rows={services.data ?? []} rowKey={(s) => s.name} onRowClick={(s) => setViewer({ kind: 'service', name: s.name, namespace: ns })} columns={[
          { key: 'name', header: 'Name' }, { key: 'type', header: 'Type' }, { key: 'cluster_ip', header: 'Cluster IP' }, { key: 'ports', header: 'Ports', render: (s) => s.ports.join(', ') }]} />}
        {tab === 'namespaces' && <DataTable<NsRow> rows={cluster.data?.namespaces ?? []} rowKey={(n) => n.name} searchKeys={[(n) => n.name]} columns={[
          { key: 'name', header: 'Namespace', render: (n) => <span className="font-mono text-xs">{n.name}</span> }, { key: 'status', header: 'Status' },
          { key: 'pod_security', header: 'Pod Security (enforce)', render: (n) => n.pod_security ? <Badge tone={n.pod_security === 'restricted' ? 'green' : 'amber'}>{n.pod_security}</Badge> : <span className="text-ink-500">not set</span> },
          { key: 'created', header: 'Created', render: (n) => relative(n.created) }]} />}
        {tab === 'events' && <DataTable rows={events.data ?? []} rowKey={(e) => `${e.object}-${e.reason}-${e.last_seen}-${e.message}`} searchKeys={[(e) => e.message, (e) => e.reason]} columns={[
          { key: 'type', header: 'Type', render: (e) => <Badge tone={e.type === 'Warning' ? 'amber' : 'gray'}>{e.type}</Badge> }, { key: 'reason', header: 'Reason' },
          { key: 'object', header: 'Object', render: (e) => <span className="font-mono text-xs">{e.object}</span> }, { key: 'message', header: 'Message', render: (e) => <span className="text-xs">{e.message}</span> },
          { key: 'last_seen', header: 'Last seen', render: (e) => relative(e.last_seen) }]} />}
      </Card>

      <Card title="Cluster operations log"><LiveTerminal jobId={job?.summary.id} height="h-80" /></Card>

      <ResourceViewer target={viewer} onClose={() => setViewer(null)} />
      <ConfirmDialog open={confirm === 'stop'} title="Stop Minikube" danger requireText={mk?.profile} confirmLabel="Stop cluster"
        message="Stops the KubeShield Minikube profile. Running lab workloads will be unavailable until it is started again." onClose={() => setConfirm(null)}
        onConfirm={() => { setConfirm(null); startJob('stop', () => kubernetesService.stop(mk!.profile)) }} />
      <ConfirmDialog open={confirm === 'delete'} title={`Delete ${ns}`} danger requireText={ns} confirmLabel="Delete namespace"
        message={<>Deletes the namespace <b>{ns}</b> and every resource in it (Deployment, Service, RBAC, Secrets, NetworkPolicies). This cannot be undone, but the environment can be redeployed.</>}
        onClose={() => setConfirm(null)} onConfirm={() => { setConfirm(null); startJob(`delete-${env}`, () => kubernetesService.remove(env)) }} />
    </>
  )
}
