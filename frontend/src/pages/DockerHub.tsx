import { CloudDownload, CloudUpload, ExternalLink, KeyRound, RefreshCw, Tag } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Badge, StatusBadge } from '@/components/common/Badge'
import { Button } from '@/components/common/Button'
import { Card } from '@/components/common/Card'
import { ErrorState, NotConfigured } from '@/components/common/Feedback'
import { CodeBlock, KeyValue, PageHeader } from '@/components/common/Misc'
import { Modal } from '@/components/common/Modal'
import { DataTable } from '@/components/tables/DataTable'
import { CommandOutput } from '@/components/terminal/CommandOutput'
import { LiveTerminal } from '@/components/terminal/LiveTerminal'
import { useApi } from '@/hooks/useApi'
import { useLatestJob } from '@/hooks/useJobWatcher'
import { useOperation } from '@/hooks/useOperation'
import { dockerService } from '@/services/dockerService'
import type { CommandResult, LabEnv } from '@/types'
import { bytes, dateTime, relative } from '@/utils/format'

interface HubTag { name: string; digest: string; size: number; last_pushed: string }

export default function DockerHub() {
  const status = useApi(() => dockerService.hubStatus(), [])
  const repo = useApi(() => dockerService.hubRepository(), [])
  const { startJob, call, pending } = useOperation()
  const [connect, setConnect] = useState(false)
  const [tagResult, setTagResult] = useState<CommandResult | null>(null)
  const job = useLatestJob((j) => j.kind.startsWith('dockerhub'))
  const auth = status.data?.auth
  const ready = auth?.username_configured && auth?.logged_in

  const push = (env: LabEnv) => startJob(`push-${env}`, () => dockerService.hubPush(env))
  const pull = (env: LabEnv) => startJob(`pull-${env}`, () => dockerService.hubPull(env))

  return (
    <>
      <PageHeader eyebrow="Build" title="DockerHub Registry" description="Tag, publish and pull the lab images. Authentication uses Docker's own credential store — KubeShield never sees your token."
        actions={<>
          <Button icon={<RefreshCw className="h-4 w-4" />} onClick={() => { status.reload(); repo.reload() }}>Refresh registry</Button>
          <Button variant="primary" icon={<KeyRound className="h-4 w-4" />} onClick={() => setConnect(true)}>Connect DockerHub</Button>
        </>} />

      {status.error && <ErrorState error={status.error} status={status.status} />}
      {auth && !auth.username_configured && <NotConfigured>Set your DockerHub username on the <Link className="underline" to="/settings">Settings</Link> page.</NotConfigured>}
      {auth && auth.username_configured && !auth.logged_in && <NotConfigured title="Not logged in to DockerHub">Click “Connect DockerHub” for the one-time terminal login steps.</NotConfigured>}
      {auth?.plaintext_credentials && <NotConfigured title="Security finding: credentials stored in plain config.json">Configure a Docker credential helper (see Connect DockerHub) so your token is not stored base64-encoded on disk.</NotConfigured>}

      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Account">
          <KeyValue items={[
            ['Username', auth?.username ?? '—'],
            ['Authentication', auth ? <StatusBadge status={auth.logged_in ? 'up' : 'logged_out'} label={auth.logged_in ? 'Logged in' : 'Not logged in'} /> : '—'],
            ['Credential store', auth?.credential_store ?? <span className="text-amber-300">none (plain file)</span>],
            ['Repository', repo.data?.repository ?? '—'],
            ['Visibility', repo.data?.status === 'ok' ? (repo.data.is_private ? 'private' : 'public') : '—'],
            ['Pulls', repo.data?.pull_count ?? '—'],
            ['Last updated', dateTime(repo.data?.last_updated)],
          ]} />
          {repo.data?.repository && <a href={`https://hub.docker.com/r/${repo.data.repository}`} target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center gap-1 text-xs text-brand-400 hover:underline">Open on DockerHub <ExternalLink className="h-3 w-3" /></a>}
        </Card>
        <Card title="Publish" subtitle="docker tag + docker push, verified by the registry digest" className="lg:col-span-2">
          <div className="grid gap-4 md:grid-cols-2">
            {(['insecure', 'hardened'] as LabEnv[]).map((env) => {
              const rec = status.data?.published.find((r: { tag: string }) => r.tag === env)
              return (
                <div key={env} className="rounded-xl border border-ink-700 bg-ink-900/40 p-4">
                  <div className="flex items-center justify-between">
                    <p className="font-mono text-sm">{auth?.username ?? 'USERNAME'}/kubeshield:<span className={env === 'insecure' ? 'text-red-300' : 'text-accent-400'}>{env}</span></p>
                    <StatusBadge status={rec?.push_status ?? 'pending'} label={rec?.push_status ? undefined : 'Not pushed'} />
                  </div>
                  <KeyValue items={[['Digest', rec?.image_digest ? <code className="text-[11px]">{rec.image_digest.slice(0, 23)}…</code> : '—'], ['Last published', relative(rec?.last_published_at)], ['Pull status', rec?.pull_status ?? '—']]} />
                  <div className="mt-3 grid grid-cols-3 gap-2">
                    <Button size="sm" icon={<Tag className="h-3.5 w-3.5" />} disabled={!auth?.username_configured}
                      onClick={async () => { const r = await call(`tag-${env}`, () => dockerService.hubTag(env)); if (r) setTagResult(r) }}>Tag</Button>
                    <Button size="sm" variant="primary" icon={<CloudUpload className="h-3.5 w-3.5" />} disabled={!ready} loading={pending === `push-${env}`} onClick={() => push(env)}>Push</Button>
                    <Button size="sm" icon={<CloudDownload className="h-3.5 w-3.5" />} disabled={!auth?.username_configured} loading={pending === `pull-${env}`} onClick={() => pull(env)}>Pull</Button>
                  </div>
                </div>
              )
            })}
          </div>
        </Card>
      </div>

      <Card title="Published tags" subtitle="Live from the DockerHub API">
        {repo.data?.status === 'not_configured' && <NotConfigured>Set a DockerHub username first.</NotConfigured>}
        {repo.data?.status === 'not_found' && <p className="text-sm text-ink-400">{repo.data.message}</p>}
        {repo.data?.status === 'error' && <ErrorState error={repo.data.message} />}
        {repo.data?.status === 'ok' && (
          <DataTable<HubTag> rows={repo.data.tags} rowKey={(r) => r.name}
            columns={[
              { key: 'name', header: 'Tag', render: (r) => <Badge tone={r.name === 'insecure' ? 'red' : 'cyan'}>{r.name}</Badge> },
              { key: 'digest', header: 'Digest', render: (r) => <code className="text-[11px] text-ink-300">{r.digest}</code> },
              { key: 'size', header: 'Size', render: (r) => bytes(r.size), sortValue: (r) => r.size },
              { key: 'last_pushed', header: 'Last pushed', render: (r) => dateTime(r.last_pushed), sortValue: (r) => r.last_pushed },
            ]} />
        )}
      </Card>

      <Card title="Publishing progress">
        <div className="space-y-3">
          <LiveTerminal jobId={job?.summary.id} height="h-72" />
          {tagResult && <CommandOutput result={tagResult} />}
        </div>
      </Card>

      <Modal open={connect} onClose={() => setConnect(false)} size="lg" title="Connect DockerHub securely">
        <div className="space-y-4 text-sm text-ink-200">
          <p>Docker stores the login, not KubeShield. Create an <b>access token</b> at hub.docker.com → Account settings → Personal access tokens (Read &amp; Write), then run these in a terminal:</p>
          <CodeBlock language="bash" code={`# 1. (recommended) store credentials in the OS keyring instead of a base64 file
sudo apt install golang-docker-credential-helpers
mkdir -p ~/.docker && jq '. + {"credsStore":"secretservice"}' ~/.docker/config.json 2>/dev/null > /tmp/cfg.json \\
  && mv /tmp/cfg.json ~/.docker/config.json || echo '{"credsStore":"secretservice"}' > ~/.docker/config.json

# 2. log in - paste the access token when prompted (it is not echoed)
docker login -u ${auth?.username ?? '<your-username>'}`} />
          <p className="text-xs text-ink-400">After logging in, press “Refresh registry”. The token never passes through the KubeShield frontend, backend, logs or MongoDB.</p>
        </div>
      </Modal>
    </>
  )
}
