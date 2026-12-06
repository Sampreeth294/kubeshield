import { motion } from 'framer-motion'
import { ArrowRight, RefreshCw, ShieldAlert, ShieldCheck } from 'lucide-react'
import { useState } from 'react'
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Badge, SeverityBadge } from '@/components/common/Badge'
import { Button } from '@/components/common/Button'
import { Card } from '@/components/common/Card'
import { ErrorState, SkeletonRows } from '@/components/common/Feedback'
import { PageHeader } from '@/components/common/Misc'
import { Modal } from '@/components/common/Modal'
import { ScoreHistory } from '@/components/charts/Charts'
import { CheckIcon, ScoreRing } from '@/components/security/CheckList'
import { useApi } from '@/hooks/useApi'
import { securityService } from '@/services/securityService'
import type { Check } from '@/types'
import { bytes, cn, dateTime } from '@/utils/format'

interface CatCell { status: string; passed: number; total: number; checks: { id: string; title: string; status: string; evidence: string }[] }
interface CatRow { category: string; label: string; insecure: CatCell; hardened: CatCell }

const LABEL: Record<string, string> = { pass: 'Passed', fail: 'Failed', unknown: 'Unknown' }
function Pill({ cell }: { cell: CatCell }) {
  const tone = cell.status === 'pass' ? 'green' : cell.status === 'fail' ? 'red' : 'amber'
  return <Badge tone={tone} icon={<CheckIcon status={cell.status} className="h-3 w-3" />}>{cell.total ? `${LABEL[cell.status]} ${cell.passed}/${cell.total}` : 'Unknown'}</Badge>
}

export default function Comparison() {
  const { data, error, status, loading, reload } = useApi(() => securityService.compare(), [])
  const history = useApi(() => securityService.scoreHistory(), [data?.compared_at])
  const [detail, setDetail] = useState<CatRow | null>(null)
  const envs = data?.environments
  const chart = (data?.categories as CatRow[] | undefined)?.map((c) => ({ name: c.label, insecure: c.insecure.passed, hardened: c.hardened.passed, total: Math.max(c.insecure.total, c.hardened.total) }))

  return (
    <>
      <PageHeader eyebrow="Report" title="Security Comparison" description="Every row below is evaluated now, against the live cluster, the local images and the latest Trivy scans. Unknown checks never count as passed."
        actions={<Button variant="primary" icon={<RefreshCw className={cn('h-4 w-4', loading && 'animate-spin')} />} onClick={reload} disabled={loading}>Re-evaluate</Button>} />
      {error && <ErrorState error={error} status={status} onRetry={reload} />}
      {!data && !error && <SkeletonRows rows={8} />}
      {data && envs && (
        <>
          <div className="grid gap-6 lg:grid-cols-[1fr_auto_1fr]">
            {(['insecure', 'hardened'] as const).map((env, idx) => {
              const e = envs[env]
              const Icon = env === 'insecure' ? ShieldAlert : ShieldCheck
              const card = (
                <motion.div key={env} initial={{ opacity: 0, x: env === 'insecure' ? -12 : 12 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: idx * 0.1 }}
                  className={cn('card p-6', env === 'insecure' ? 'border-red-500/30' : 'border-accent-500/30')}>
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <p className={cn('label flex items-center gap-1.5', env === 'insecure' ? 'text-red-300' : 'text-accent-400')}><Icon className="h-3.5 w-3.5" />{env} environment</p>
                      <p className="mt-2 font-mono text-sm">{e.image.ref}</p>
                      <div className="mt-3 grid grid-cols-2 gap-x-6 gap-y-1.5 text-xs">
                        <span className="text-ink-400">Image size</span><span>{bytes(e.image.size_bytes)}</span>
                        <span className="text-ink-400">Base image</span><span>{e.image.base_image ?? '—'}</span>
                        <span className="text-ink-400">Container user</span><span>{e.image.user ?? '—'}</span>
                        <span className="text-ink-400">Packages</span><span>{e.image.packages ?? '—'}</span>
                        <span className="text-ink-400">Vulnerabilities</span><span className="font-mono">{e.image.vulnerabilities ? `${e.image.vulnerabilities.critical}C ${e.image.vulnerabilities.high}H ${e.image.vulnerabilities.medium}M ${e.image.vulnerabilities.low}L` : 'not scanned'}</span>
                        <span className="text-ink-400">Deployed</span><span>{e.deployed ? 'yes' : 'no'}{e.deployed && !e.runtime_available ? ' (runtime check unavailable)' : ''}</span>
                      </div>
                    </div>
                    <ScoreRing score={e.score.score} label="/ 100" />
                  </div>
                  <div className="mt-4 flex gap-3 text-xs"><span className="text-emerald-300">{e.score.passed} passed</span><span className="text-red-300">{e.score.failed} failed</span><span className="text-amber-300">{e.score.unknown} unknown</span></div>
                </motion.div>
              )
              return idx === 0 ? [card, <div key="arrow" className="hidden items-center lg:flex"><div className="rounded-full border border-ink-600 bg-ink-850 p-3"><ArrowRight className="h-5 w-5 text-accent-400" /></div></div>] : card
            })}
          </div>
          <p className="text-center text-sm text-ink-300">Score improvement: <b className={data.score_delta >= 0 ? 'text-emerald-300' : 'text-red-300'}>{data.score_delta >= 0 ? '+' : ''}{data.score_delta} points</b> · evaluated {dateTime(data.compared_at)} · <span className="text-ink-400">{envs.hardened.score.method}</span></p>

          <Card title="Before-and-after by category" subtitle="Click a row for the individual checks">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[620px] text-sm">
                <thead className="text-left text-[11px] uppercase tracking-wider text-ink-400"><tr><th className="py-2">Category</th><th className="text-red-300">Insecure</th><th className="text-accent-400">Hardened</th><th>Change</th></tr></thead>
                <tbody className="divide-y divide-ink-800">
                  {(data.categories as CatRow[]).map((c) => (
                    <tr key={c.category} className="cursor-pointer hover:bg-ink-800/40" onClick={() => setDetail(c)}>
                      <td className="py-3 font-medium text-ink-100">{c.label}</td><td><Pill cell={c.insecure} /></td><td><Pill cell={c.hardened} /></td>
                      <td className="text-xs">{c.insecure.status === 'fail' && c.hardened.status === 'pass' ? <span className="text-emerald-300">Fixed</span> : c.hardened.status === 'fail' ? <span className="text-red-300">Needs work</span> : c.hardened.status === 'unknown' ? <span className="text-amber-300">Unverified</span> : <span className="text-ink-400">Unchanged</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <div className="grid gap-6 xl:grid-cols-2">
            <Card title="Passed checks per category" subtitle="Values are counts of verified checks">
              <div className="h-80"><ResponsiveContainer>
                <BarChart data={chart} layout="vertical" margin={{ left: 40 }}>
                  <CartesianGrid horizontal={false} stroke="#16213a" />
                  <XAxis type="number" allowDecimals={false} stroke="#5b6b8f" fontSize={11} />
                  <YAxis type="category" dataKey="name" width={150} stroke="#5b6b8f" fontSize={11} />
                  <Tooltip contentStyle={{ background: '#0b1222', border: '1px solid #1e2b4a', borderRadius: 10, fontSize: 12 }} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="insecure" fill="#ef4444" radius={[0, 4, 4, 0]} animationDuration={900} />
                  <Bar dataKey="hardened" fill="#22d3ee" radius={[0, 4, 4, 0]} animationDuration={900} />
                </BarChart>
              </ResponsiveContainer></div>
            </Card>
            <Card title="Score history" subtitle="Every comparison is stored in MongoDB"><ScoreHistory points={history.data} height={320} /></Card>
          </div>

          <div className="grid gap-6 xl:grid-cols-2">
            <Card title={`Security improvements (${data.improvements.length})`} subtitle="Failed in insecure → passed in hardened">
              <ul className="space-y-2">
                {data.improvements.map((i: { id: string; title: string; severity: string; before: string; after: string }) => (
                  <li key={i.id} className="rounded-xl border border-ink-700 p-3">
                    <div className="flex items-center gap-2"><span className="font-mono text-xs text-ink-400">{i.id}</span><span className="flex-1 text-sm text-ink-100">{i.title}</span><SeverityBadge severity={i.severity} /></div>
                    <div className="mt-2 grid gap-2 text-xs md:grid-cols-2"><p className="rounded-lg bg-red-500/5 p-2 text-red-200">Before: {i.before}</p><p className="rounded-lg bg-emerald-500/5 p-2 text-emerald-200">After: {i.after}</p></div>
                  </li>
                ))}
                {!data.improvements.length && <p className="text-sm text-ink-400">No verified improvements yet – deploy both environments and run the hardening workflow.</p>}
              </ul>
            </Card>
            <Card title={`Remaining issues in hardened (${data.remaining_issues.length})`} subtitle="Failed or unverified checks with remediation">
              <ul className="space-y-2">
                {(data.remaining_issues as Check[]).map((c) => (
                  <li key={c.id} className="rounded-xl border border-ink-700 p-3 text-sm">
                    <div className="flex items-center gap-2"><CheckIcon status={c.status} /><span className="font-mono text-xs text-ink-400">{c.id}</span><span className="flex-1">{c.title}</span><SeverityBadge severity={c.severity} /></div>
                    <p className="mt-1 text-xs text-ink-300">{c.evidence}</p><p className="mt-1 text-xs text-emerald-300">→ {c.recommendation}</p>
                  </li>
                ))}
              </ul>
            </Card>
          </div>
        </>
      )}
      <Modal open={!!detail} onClose={() => setDetail(null)} size="lg" title={detail?.label ?? ''}>
        {detail && (
          <div className="grid gap-4 md:grid-cols-2">
            {(['insecure', 'hardened'] as const).map((env) => (
              <div key={env}><p className={cn('label mb-2', env === 'insecure' ? 'text-red-300' : 'text-accent-400')}>{env}</p>
                {detail[env].checks.map((c) => (
                  <div key={c.id} className="mb-2 rounded-lg border border-ink-700 p-2.5 text-xs">
                    <div className="flex items-center gap-2"><CheckIcon status={c.status} /><span className="font-mono text-ink-400">{c.id}</span><span>{c.title}</span></div>
                    <p className="mt-1 text-ink-300">{c.evidence || '—'}</p>
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}
      </Modal>
    </>
  )
}
