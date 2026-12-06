import { KeyRound, Save, ShieldCheck } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { Badge } from '@/components/common/Badge'
import { Button } from '@/components/common/Button'
import { Card } from '@/components/common/Card'
import { ErrorState } from '@/components/common/Feedback'
import { KeyValue, PageHeader } from '@/components/common/Misc'
import { useAppStore } from '@/context/appStore'
import { useApi } from '@/hooks/useApi'
import { useOperation } from '@/hooks/useOperation'
import { systemService } from '@/services/systemService'

interface LabForm { dockerhub_username: string; minikube_profile: string; minikube_memory_mb: number; minikube_cpus: number }

export default function Settings() {
  const settings = useApi(() => systemService.settings(), [])
  const mongo = useApi(() => systemService.mongodb(), [])
  const token = useAppStore((s) => s.token)
  const setToken = useAppStore((s) => s.setToken)
  const [tokenInput, setTokenInput] = useState('')
  const [verified, setVerified] = useState<string | null>(null)
  const { call, pending } = useOperation()
  const { register, handleSubmit, reset, formState: { errors, isDirty } } = useForm<LabForm>()
  useEffect(() => { if (settings.data) reset(settings.data.lab) }, [settings.data, reset])

  return (
    <>
      <PageHeader eyebrow="System" title="Settings" description="Non-secret lab configuration is stored in MongoDB (projects collection). Secrets are never configured here." />
      {settings.error && <ErrorState error={settings.error} status={settings.status} />}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Operator access" icon={<KeyRound className="h-4 w-4" />}>
          <p className="text-sm text-ink-300">Operations that change anything (build, push, deploy, Ansible, Git) require the operator token from <code>KUBESHIELD_ADMIN_TOKEN</code> in your <code>.env</code>. It is kept only in this browser tab's session storage.</p>
          {!settings.data?.operator_token_configured && settings.data && <p className="mt-3 text-xs text-amber-300">The backend has no token configured yet – sensitive operations are disabled.</p>}
          <form className="mt-4 flex gap-2" onSubmit={async (e) => {
            e.preventDefault(); setToken(tokenInput.trim())
            const r = await call('verify', () => systemService.whoami(), 'Operator token accepted')
            setVerified(r ? r.operator : null); if (!r) setToken(''); setTokenInput('')
          }}>
            <input type="password" autoComplete="off" className="input" placeholder={token ? '•••••••• (set for this session)' : 'Paste operator token'} value={tokenInput} onChange={(e) => setTokenInput(e.target.value)} />
            <Button type="submit" variant="primary" loading={pending === 'verify'} disabled={!tokenInput}>Verify</Button>
            {token && <Button type="button" variant="ghost" onClick={() => { setToken(''); setVerified(null) }}>Sign out</Button>}
          </form>
          <p className="mt-2 text-xs">{token ? <Badge tone="green" icon={<ShieldCheck className="h-3 w-3" />}>Operator{verified ? `: ${verified}` : ''}</Badge> : <Badge tone="amber">Read-only</Badge>}</p>
        </Card>
        <Card title="Lab configuration">
          <form className="space-y-3" onSubmit={handleSubmit(async (v) => { const r = await call('save', () => systemService.updateSettings({ ...v, minikube_memory_mb: Number(v.minikube_memory_mb), minikube_cpus: Number(v.minikube_cpus) }), 'Settings saved to MongoDB'); if (r) settings.reload() })}>
            <label className="block space-y-1"><span className="label">DockerHub username</span>
              <input className="input" placeholder="yourdockerid" {...register('dockerhub_username', { pattern: { value: /^[a-z0-9]{4,30}$/, message: '4-30 lowercase letters or digits' } })} />
              {errors.dockerhub_username && <span className="text-xs text-red-400">{errors.dockerhub_username.message}</span>}</label>
            <label className="block space-y-1"><span className="label">Minikube profile</span>
              <input className="input" {...register('minikube_profile', { required: true, pattern: { value: /^[a-z0-9]([-a-z0-9]*[a-z0-9])?$/, message: 'lowercase DNS name' } })} />
              {errors.minikube_profile && <span className="text-xs text-red-400">{errors.minikube_profile.message || 'required'}</span>}</label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block space-y-1"><span className="label">Minikube memory (MB)</span>
                <input type="number" className="input" {...register('minikube_memory_mb', { min: { value: 1800, message: '≥ 1800' }, max: { value: 16384, message: '≤ 16384' } })} />
                {errors.minikube_memory_mb && <span className="text-xs text-red-400">{errors.minikube_memory_mb.message}</span>}</label>
              <label className="block space-y-1"><span className="label">Minikube CPUs</span>
                <input type="number" className="input" {...register('minikube_cpus', { min: { value: 2, message: '≥ 2' }, max: { value: 16, message: '≤ 16' } })} />
                {errors.minikube_cpus && <span className="text-xs text-red-400">{errors.minikube_cpus.message}</span>}</label>
            </div>
            <Button type="submit" variant="primary" icon={<Save className="h-4 w-4" />} disabled={!isDirty} loading={pending === 'save'}>Save</Button>
          </form>
        </Card>
        <Card title="MongoDB">
          {mongo.data && <KeyValue items={[['Status', mongo.data.status === 'up' ? <Badge tone="green">connected</Badge> : <Badge tone="red">{mongo.data.error ?? 'down'}</Badge>], ['Database', mongo.data.database], ['Server version', mongo.data.server_version], ['Collections', mongo.data.collections ? Object.keys(mongo.data.collections).length : '—']]} />}
        </Card>
        <Card title="Backend">
          <KeyValue items={[['Project root', <code className="text-xs">{settings.data?.project_root}</code>], ['API docs', <a className="text-brand-400 hover:underline" href="/docs" target="_blank" rel="noreferrer">FastAPI /docs</a>]]} />
        </Card>
      </div>
    </>
  )
}
