import { CloudUpload, GitBranch, GitCommitHorizontal, Plus, RefreshCw } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Badge, StatusBadge } from '@/components/common/Badge'
import { Button } from '@/components/common/Button'
import { Card } from '@/components/common/Card'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { ErrorState, NotConfigured, SkeletonRows } from '@/components/common/Feedback'
import { KeyValue, PageHeader } from '@/components/common/Misc'
import { DataTable } from '@/components/tables/DataTable'
import { LiveTerminal } from '@/components/terminal/LiveTerminal'
import { useApi } from '@/hooks/useApi'
import { useLatestJob } from '@/hooks/useJobWatcher'
import { useOperation } from '@/hooks/useOperation'
import { gitService } from '@/services/gitService'
import { dateTime, relative } from '@/utils/format'

interface FileRow { path: string; staged: boolean; untracked: boolean; label: string }

export default function GitRepository() {
  const status = useApi(() => gitService.status(), [])
  const commits = useApi(() => gitService.commits(50), [])
  const { startJob, call, pending } = useOperation()
  const [selected, setSelected] = useState<string[]>([])
  const [confirm, setConfirm] = useState<'commit' | 'push' | null>(null)
  const { register, handleSubmit, getValues, reset, formState: { errors } } = useForm<{ message: string }>()
  const job = useLatestJob((j) => j.kind === 'git.push')
  const st = status.data
  const reload = () => { status.reload(); commits.reload() }

  return (
    <>
      <PageHeader eyebrow="Automate" title="Git Repository" description="Version history of the KubeShield project. Publishing actions are explicit: you choose files to stage, write the commit message and confirm the push. Force-push and history rewriting are blocked by the backend."
        actions={<Button icon={<RefreshCw className="h-4 w-4" />} onClick={reload}>Refresh status</Button>} />
      {status.error && <ErrorState error={status.error} status={status.status} />}
      {st?.state === 'not_initialized' && <NotConfigured title="Not a Git repository yet">{st.message}</NotConfigured>}
      {st?.state === 'not_installed' && <NotConfigured title="Git is not installed" />}
      {!st && !status.error && <SkeletonRows />}
      {st?.state === 'ok' && (
        <>
          <div className="grid gap-6 lg:grid-cols-3">
            <Card title="Repository" icon={<GitBranch className="h-4 w-4" />}>
              <KeyValue items={[
                ['Remote', st.remotes.length ? st.remotes.map((r: string) => <div key={r} className="font-mono text-xs">{r}</div>) : <span className="text-amber-300">no remote</span>],
                ['Branch', <Badge tone="violet">{st.branch}</Badge>],
                ['Upstream', st.upstream ?? '—'],
                ['Ahead / behind', `${st.ahead} / ${st.behind}`],
                ['Working tree', st.clean ? <StatusBadge status="pass" label="clean" /> : <StatusBadge status="warning" label={`${st.files.length} changes`} />],
              ]} />
            </Card>
            <Card title="Latest commit" icon={<GitCommitHorizontal className="h-4 w-4" />} className="lg:col-span-2">
              {st.latest_commit ? (
                <div className="space-y-1">
                  <p className="text-base text-white">{st.latest_commit.subject}</p>
                  <p className="text-xs text-ink-400"><code className="text-accent-400">{st.latest_commit.short}</code> · {st.latest_commit.author} · {dateTime(st.latest_commit.date)}</p>
                </div>
              ) : <p className="text-sm text-ink-400">No commits yet.</p>}
              <div className="mt-4 flex flex-wrap gap-2">
                <Button variant="primary" icon={<CloudUpload className="h-4 w-4" />} disabled={!st.remotes.length} loading={pending === 'push'} onClick={() => setConfirm('push')}>Push to GitHub</Button>
              </div>
            </Card>
          </div>

          <div className="grid gap-6 xl:grid-cols-2">
            <Card title="Changed files" subtitle="Select files to stage (secret files are refused by the backend)"
              actions={<Button size="sm" icon={<Plus className="h-3.5 w-3.5" />} disabled={!selected.length} loading={pending === 'stage'}
                onClick={async () => { const r = await call('stage', () => gitService.stage(selected), `Staged ${selected.length} file(s)`); if (r) { setSelected([]); reload() } }}>Stage selected ({selected.length})</Button>}>
              <DataTable rows={st.files as FileRow[]} rowKey={(f) => f.path} searchKeys={[(f) => f.path]} pageSize={12}
                columns={[
                  { key: 'sel', header: '', render: (f) => <input type="checkbox" className="accent-brand-500" checked={selected.includes(f.path)} onChange={(e) => setSelected((s) => e.target.checked ? [...s, f.path] : s.filter((x) => x !== f.path))} /> },
                  { key: 'path', header: 'File', render: (f) => <span className="font-mono text-xs">{f.path}</span>, sortValue: (f) => f.path },
                  { key: 'label', header: 'Change', render: (f) => <Badge tone={f.untracked ? 'gray' : f.label === 'deleted' ? 'red' : 'amber'}>{f.label}</Badge> },
                  { key: 'staged', header: 'Staged', render: (f) => f.staged ? <Badge tone="green">staged</Badge> : <span className="text-xs text-ink-500">no</span> },
                ]} empty={<p className="p-6 text-center text-sm text-ink-400">Working tree clean – no uncommitted changes.</p>} />
            </Card>
            <Card title="Create commit">
              <form className="space-y-3" onSubmit={handleSubmit(() => setConfirm('commit'))}>
                <textarea className="input min-h-28 font-mono" placeholder="feat(phase-7): add Ansible hardening playbooks" {...register('message', { required: 'A commit message is required', minLength: { value: 3, message: 'At least 3 characters' }, maxLength: { value: 500, message: 'At most 500 characters' } })} />
                {errors.message && <p className="text-xs text-red-400">{errors.message.message}</p>}
                <p className="text-xs text-ink-400">{(st.files as FileRow[]).filter((f) => f.staged).length} staged file(s) will be committed as <b>{st.latest_commit?.author ?? 'your git user'}</b>.</p>
                <Button type="submit" variant="primary" icon={<GitCommitHorizontal className="h-4 w-4" />} loading={pending === 'commit'}>Commit staged changes</Button>
              </form>
              <LiveTerminal className="mt-4" jobId={job?.summary.id} height="h-40" />
            </Card>
          </div>
        </>
      )}

      <Card title="Commit history" subtitle="git log · mirrored into git_activities">
        <DataTable rows={commits.data ?? []} rowKey={(c) => c.hash} searchKeys={[(c) => c.subject, (c) => c.author, (c) => c.short]} pageSize={12}
          columns={[
            { key: 'short', header: 'Commit', render: (c) => <code className="text-xs text-accent-400">{c.short}</code> },
            { key: 'subject', header: 'Message', render: (c) => <span className="text-sm">{c.subject}</span> },
            { key: 'author', header: 'Author', sortValue: (c) => c.author },
            { key: 'date', header: 'Date', render: (c) => <span title={c.date}>{relative(c.date)}</span>, sortValue: (c) => c.date },
          ]} />
      </Card>

      <ConfirmDialog open={confirm === 'commit'} title="Create commit" confirmLabel="Commit" onClose={() => setConfirm(null)}
        message={<>Commit the staged files with message:<pre className="mt-2 whitespace-pre-wrap rounded bg-ink-950 p-2 font-mono text-xs">{getValues('message')}</pre></>}
        onConfirm={async () => { setConfirm(null); const r = await call('commit', () => gitService.commit(getValues('message')), 'Commit created'); if (r) { reset(); reload() } }} />
      <ConfirmDialog open={confirm === 'push'} title="Push to GitHub" requireText={st?.branch} confirmLabel="Push"
        message={<>Publishes branch <b>{st?.branch}</b> to <code>origin</code>. This is a normal (never forced) push. Credentials come from your SSH key or Git credential helper.</>}
        onClose={() => setConfirm(null)} onConfirm={() => { setConfirm(null); startJob('push', () => gitService.push(st.branch)) }} />
    </>
  )
}
