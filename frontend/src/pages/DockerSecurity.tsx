import { HardDrive, Trash2 } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Badge, StatusBadge } from '@/components/common/Badge'
import { Button } from '@/components/common/Button'
import { Card } from '@/components/common/Card'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { ErrorState, NotConfigured, SkeletonRows } from '@/components/common/Feedback'
import { CodeBlock, KeyValue, PageHeader, Stat } from '@/components/common/Misc'
import { Modal } from '@/components/common/Modal'
import { ImageCard } from '@/components/docker/ImageCard'
import { DataTable } from '@/components/tables/DataTable'
import { CommandOutput } from '@/components/terminal/CommandOutput'
import { LiveTerminal } from '@/components/terminal/LiveTerminal'
import { useApi } from '@/hooks/useApi'
import { useLatestJob } from '@/hooks/useJobWatcher'
import { useOperation } from '@/hooks/useOperation'
import { dockerService } from '@/services/dockerService'
import { securityService } from '@/services/securityService'
import type { CommandResult, ImageInfo, LabEnv } from '@/types'
import { bytes } from '@/utils/format'

const ENVS: LabEnv[] = ['insecure', 'hardened']

export default function DockerSecurity() {
  const status = useApi(() => dockerService.status(), [])
  const images = useApi(() => dockerService.images(), [])
  const insecure = useApi(() => dockerService.inspect('insecure').catch(() => null), [])
  const hardened = useApi(() => dockerService.inspect('hardened').catch(() => null), [])
  const containers = useApi(() => dockerService.containers(), [], { interval: 15000 })
  const { startJob, call, pending } = useOperation()
  const [inspectEnv, setInspectEnv] = useState<LabEnv | null>(null)
  const [dockerfile, setDockerfile] = useState<{ env: LabEnv; content: string } | null>(null)
  const [lastCommand, setLastCommand] = useState<CommandResult | null>(null)
  const [cleanup, setCleanup] = useState(false)
  const history = useApi(() => (inspectEnv ? dockerService.history(inspectEnv) : Promise.resolve([])), [inspectEnv])
  const job = useLatestJob((j) => j.kind.startsWith('docker') || j.kind === 'scanner.scan')

  const infos: Record<LabEnv, ImageInfo | null | undefined> = { insecure: insecure.data, hardened: hardened.data }
  const record = (env: LabEnv) => images.data?.records.find((r) => r.tag === env && r.registry === 'local')
  const daemon = status.data?.daemon

  return (
    <>
      <PageHeader eyebrow="Build" title="Docker Security" description="Build the deliberately weak and the hardened image from the same application, then inspect, run and scan them. Every value below comes from the Docker engine." />

      {status.error && <ErrorState error={status.error} status={status.status} onRetry={status.reload} />}
      {daemon && daemon.status !== 'up' && (
        <NotConfigured title={daemon.status === 'not_installed' ? 'Docker is not installed' : 'Docker daemon unreachable'}>{daemon.error ?? 'Start Docker and make sure your user is in the docker group.'}</NotConfigured>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="Daemon" value={daemon ? <StatusBadge status={daemon.status} /> : '—'} hint={daemon?.os} />
        <Stat label="Docker version" value={daemon?.server_version ?? '—'} tone="cyan" />
        <Stat label="Running containers" value={daemon?.containers_running ?? '—'} hint={`${daemon?.containers_total ?? '—'} total`} tone="violet" />
        <Stat label="Images" value={daemon?.images_total ?? '—'} hint={`${images.data?.local.length ?? 0} kubeshield`} tone="green" />
        <Stat label="Disk usage" value={status.data?.disk_usage?.find((d: { Type: string }) => d.Type === 'Images')?.Size ?? '—'}
          hint={status.data?.disk_usage?.map((d: { Type: string; Size: string }) => `${d.Type} ${d.Size}`).join(' · ')} icon={<HardDrive className="h-4 w-4" />} tone="amber" />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {ENVS.map((env) => (
          <ImageCard key={env} env={env} info={infos[env]} record={record(env)} pending={pending}
            onBuild={() => startJob(`build-${env}`, () => dockerService.build(env))}
            onInspect={() => setInspectEnv(env)}
            onScan={() => startJob(`scan-${env}`, () => securityService.scan('image', env))}
            onDockerfile={async () => { const d = await call('df', () => dockerService.dockerfile(env)); if (d) setDockerfile({ env, content: d.content }) }}
            onRun={() => startJob(`run-${env}`, () => dockerService.run(env))}
            onStop={async () => { const r = await call(`stop-${env}`, () => dockerService.stop(env)); if (r) { setLastCommand(r); containers.reload() } }}
          />
        ))}
      </div>

      <Card title="Image comparison" subtitle="docker image inspect + latest Trivy scan">
        {!infos.insecure && !infos.hardened ? <SkeletonRows rows={3} /> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead className="text-left text-[11px] uppercase tracking-wider text-ink-400"><tr><th className="py-2">Property</th><th className="text-red-300">Insecure</th><th className="text-accent-400">Hardened</th></tr></thead>
              <tbody className="divide-y divide-ink-800">
                {([
                  ['Image size', (i: ImageInfo) => bytes(i.size_bytes)],
                  ['Base image', (i: ImageInfo) => i.base_image ?? '—'],
                  ['Running user', (i: ImageInfo) => <span className={i.runs_as_root ? 'text-red-300' : 'text-emerald-300'}>{i.user}</span>],
                  ['Layers', (i: ImageInfo) => i.layers],
                  ['Credentials in ENV', (i: ImageInfo) => i.secrets_in_env.length ? <Badge tone="red">{i.secrets_in_env.join(', ')}</Badge> : <Badge tone="green">none</Badge>],
                  ['HEALTHCHECK', (i: ImageInfo) => i.healthcheck ? <Badge tone="green">defined</Badge> : <Badge tone="amber">missing</Badge>],
                  ['Exposed ports', (i: ImageInfo) => i.exposed_ports.join(', ') || '—'],
                  ['Command', (i: ImageInfo) => <code className="text-xs">{(i.cmd ?? []).join(' ')}</code>],
                ] as [string, (i: ImageInfo) => ReactNode][]).map(([label, fn]) => (
                  <tr key={label}><td className="py-2.5 text-ink-400">{label}</td>{ENVS.map((e) => <td key={e} className="py-2.5">{infos[e] ? fn(infos[e]!) : <span className="text-ink-500">not built</span>}</td>)}</tr>
                ))}
                <tr><td className="py-2.5 text-ink-400">Vulnerabilities (C/H/M/L)</td>{ENVS.map((e) => { const v = record(e)?.vulnerabilities; return <td key={e} className="py-2.5 font-mono text-xs">{v ? `${v.critical} / ${v.high} / ${v.medium} / ${v.low}` : 'not scanned'}</td> })}</tr>
                <tr><td className="py-2.5 text-ink-400">Packages</td>{ENVS.map((e) => <td key={e} className="py-2.5">{record(e)?.packages ?? '—'}</td>)}</tr>
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <div className="grid gap-6 xl:grid-cols-5">
        <Card title="Docker terminal" subtitle="Real command output from the backend" className="xl:col-span-3">
          <div className="space-y-3">
            <LiveTerminal jobId={job?.summary.id} height="h-80" />
            {lastCommand && <CommandOutput result={lastCommand} />}
          </div>
        </Card>
        <Card title="Lab containers" subtitle="label io.kubeshield.lab=true" className="xl:col-span-2"
          actions={<Button size="sm" variant="danger" icon={<Trash2 className="h-3.5 w-3.5" />} onClick={() => setCleanup(true)} disabled={!containers.data?.length}>Remove all</Button>}>
          <DataTable rows={containers.data ?? []} rowKey={(r) => r.ID} pageSize={6}
            columns={[
              { key: 'Names', header: 'Name', render: (r) => <span className="font-mono text-xs">{r.Names}</span> },
              { key: 'Image', header: 'Image', render: (r) => <span className="text-xs">{r.Image}</span> },
              { key: 'State', header: 'State', render: (r) => <StatusBadge status={r.State === 'running' ? 'running' : 'stopped'} label={r.Status} /> },
              { key: 'Ports', header: 'Ports', render: (r) => <span className="text-xs text-ink-300">{r.Ports || '—'}</span> },
            ]} />
        </Card>
      </div>

      <Modal open={!!inspectEnv} onClose={() => setInspectEnv(null)} size="xl" title={`docker image inspect kubeshield:${inspectEnv}`}>
        {inspectEnv && infos[inspectEnv] && (
          <div className="grid gap-5 lg:grid-cols-2">
            <div className="space-y-4">
              <KeyValue items={[['ID', <code className="text-xs">{infos[inspectEnv]!.id.slice(7, 19)}</code>], ['Created', infos[inspectEnv]!.created], ['Architecture', `${infos[inspectEnv]!.os}/${infos[inspectEnv]!.architecture ?? ''}`], ['User', infos[inspectEnv]!.user], ['Digests', infos[inspectEnv]!.repo_digests?.join(', ') || 'not pushed']]} />
              <div>
                <p className="label mb-2">Environment (sensitive values masked)</p>
                <div className="space-y-1 font-mono text-xs">{infos[inspectEnv]!.env.map((e) => <div key={e.name} className={e.sensitive ? 'text-red-300' : 'text-ink-300'}>{e.name}={e.value}</div>)}</div>
              </div>
            </div>
            <div>
              <p className="label mb-2">Layers and history (docker history)</p>
              <div className="max-h-[60vh] space-y-1.5 overflow-y-auto">
                {(history.data ?? []).map((h: { ID: string; CreatedBy: string; Size: string }, i: number) => (
                  <div key={i} className="rounded-lg border border-ink-700 bg-ink-950 p-2">
                    <div className="flex justify-between text-[11px] text-ink-400"><span>#{(history.data?.length ?? 0) - i}</span><span>{h.Size}</span></div>
                    <code className="block break-all text-[11px] text-ink-200">{h.CreatedBy}</code>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </Modal>
      <Modal open={!!dockerfile} onClose={() => setDockerfile(null)} size="lg" title={`docker/${dockerfile?.env}/Dockerfile`}>
        {dockerfile && <CodeBlock code={dockerfile.content} language="dockerfile" maxHeight="max-h-[65vh]" />}
      </Modal>
      <ConfirmDialog open={cleanup} danger title="Remove lab containers" requireText="remove-lab-containers" confirmLabel="Remove"
        message="Force-removes every container labelled io.kubeshield.lab=true. Your other containers are not touched."
        onClose={() => setCleanup(false)}
        onConfirm={async () => { setCleanup(false); await call('cleanup', () => dockerService.cleanup(), 'Lab containers removed'); containers.reload() }} />
    </>
  )
}
