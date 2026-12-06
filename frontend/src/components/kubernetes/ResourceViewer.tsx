import { useState } from 'react'
import { useApi } from '@/hooks/useApi'
import { kubernetesService } from '@/services/kubernetesService'
import { ErrorState, SkeletonRows } from '../common/Feedback'
import { CodeBlock } from '../common/Misc'
import { Modal } from '../common/Modal'
import { Tabs } from '../common/Tabs'

/** Pod/resource details: sanitized YAML (sensitive env values masked) and logs. */
export function ResourceViewer({ target, onClose }: { target: { kind: string; name: string; namespace: string } | null; onClose: () => void }) {
  const [tab, setTab] = useState<'yaml' | 'logs'>('yaml')
  const yaml = useApi(() => (target ? kubernetesService.yaml(target.kind, target.name, target.namespace) : Promise.resolve(null)), [target?.name, target?.kind])
  const logs = useApi(() => (target && target.kind === 'pod' && tab === 'logs' ? kubernetesService.logs(target.name, target.namespace) : Promise.resolve(null)), [target?.name, tab])
  return (
    <Modal open={!!target} onClose={() => { setTab('yaml'); onClose() }} size="xl" title={target ? `${target.kind}/${target.name} · ${target.namespace}` : ''}>
      {target?.kind === 'pod' && <Tabs className="mb-4 w-fit" tabs={[{ id: 'yaml', label: 'YAML' }, { id: 'logs', label: 'Logs' }]} value={tab} onChange={setTab} />}
      {tab === 'yaml' && (yaml.loading ? <SkeletonRows rows={8} /> : yaml.error ? <ErrorState error={yaml.error} /> : <CodeBlock code={yaml.data?.yaml ?? ''} language="yaml" maxHeight="max-h-[62vh]" />)}
      {tab === 'logs' && (logs.loading ? <SkeletonRows rows={8} /> : logs.error ? <ErrorState error={logs.error} /> : <CodeBlock code={logs.data?.logs || '(no log output)'} language="kubectl logs --tail=200" maxHeight="max-h-[62vh]" />)}
      <p className="mt-3 text-[11px] text-ink-400">Managed fields and last-applied annotations are stripped and sensitive env values are masked server-side before display.</p>
    </Modal>
  )
}
