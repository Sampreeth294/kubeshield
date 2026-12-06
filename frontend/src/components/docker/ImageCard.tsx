import { FileCode2, Hammer, Play, Radar, ScanSearch, Square } from 'lucide-react'
import type { ImageInfo, LabEnv } from '@/types'
import { bytes, relative } from '@/utils/format'
import { Badge, StatusBadge } from '../common/Badge'
import { Button } from '../common/Button'
import { KeyValue } from '../common/Misc'

interface Props {
  env: LabEnv
  info?: ImageInfo | null
  record?: { build_status?: string; scan_status?: string; vulnerabilities?: Record<string, number>; updated_at?: string }
  pending: string | null
  onBuild: () => void; onInspect: () => void; onScan: () => void; onDockerfile: () => void; onRun: () => void; onStop: () => void
}

export function ImageCard({ env, info, record, pending, onBuild, onInspect, onScan, onDockerfile, onRun, onStop }: Props) {
  const insecure = env === 'insecure'
  const v = record?.vulnerabilities
  return (
    <div className={`card overflow-hidden ${insecure ? 'border-red-500/25' : 'border-accent-500/25'}`}>
      <div className={`h-1 ${insecure ? 'bg-gradient-to-r from-red-500 to-orange-500' : 'bg-gradient-to-r from-brand-500 to-accent-400'}`} />
      <div className="space-y-4 p-5">
        <div className="flex items-start justify-between">
          <div>
            <p className="label">{insecure ? 'Insecure image' : 'Hardened image'}</p>
            <p className="mt-1 font-mono text-base text-white">kubeshield:<span className={insecure ? 'text-red-300' : 'text-accent-400'}>{env}</span></p>
          </div>
          <StatusBadge status={info ? (record?.build_status ?? 'built') : (record?.build_status ?? 'pending')} label={info ? 'Built' : record?.build_status === 'failed' ? 'Build failed' : 'Not built'} />
        </div>
        <KeyValue items={[
          ['Image size', bytes(info?.size_bytes)],
          ['Base image', info?.base_image ?? '—'],
          ['User', info ? <span className={info.runs_as_root ? 'text-red-300' : 'text-emerald-300'}>{info.user}</span> : '—'],
          ['Layers', info?.layers ?? '—'],
          ['Secrets in ENV', info ? (info.secrets_in_env.length ? <Badge tone="red">{info.secrets_in_env.length} found</Badge> : <Badge tone="green">none</Badge>) : '—'],
          ['Vulnerabilities', v ? <span className="font-mono text-xs"><span className="text-red-400">{v.critical}C</span> · <span className="text-orange-300">{v.high}H</span> · <span className="text-amber-300">{v.medium}M</span> · <span className="text-brand-400">{v.low}L</span></span> : 'not scanned'],
          ['Last update', relative(record?.updated_at)],
        ]} />
        <div className="grid grid-cols-2 gap-2">
          <Button variant="primary" icon={<Hammer className="h-4 w-4" />} loading={pending === `build-${env}`} onClick={onBuild}>Build</Button>
          <Button icon={<ScanSearch className="h-4 w-4" />} onClick={onInspect} disabled={!info}>Inspect</Button>
          <Button icon={<Radar className="h-4 w-4" />} loading={pending === `scan-${env}`} onClick={onScan} disabled={!info}>Scan</Button>
          <Button icon={<FileCode2 className="h-4 w-4" />} onClick={onDockerfile}>Dockerfile</Button>
          <Button icon={<Play className="h-4 w-4" />} loading={pending === `run-${env}`} onClick={onRun} disabled={!info}>Run test</Button>
          <Button icon={<Square className="h-4 w-4" />} loading={pending === `stop-${env}`} onClick={onStop}>Stop</Button>
        </div>
      </div>
    </div>
  )
}
