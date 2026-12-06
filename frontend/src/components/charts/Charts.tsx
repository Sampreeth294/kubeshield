import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { SEVERITY_COLORS, SEVERITY_ORDER } from '@/utils/format'
import { EmptyState } from '../common/Feedback'

const axis = { stroke: '#5b6b8f', fontSize: 11, tickLine: false, axisLine: false }
const tooltip = { contentStyle: { background: '#0b1222', border: '1px solid #1e2b4a', borderRadius: 10, fontSize: 12 }, labelStyle: { color: '#b9c4de' } }

export function SeverityDonut({ counts, height = 220 }: { counts: Record<string, number> | undefined; height?: number }) {
  const data = SEVERITY_ORDER.map((s) => ({ name: s, value: counts?.[s] ?? 0 })).filter((d) => d.value > 0)
  const total = data.reduce((a, b) => a + b.value, 0)
  if (!total) return <EmptyState title="No open findings" message="Run a scan to populate this chart." />
  return (
    <div className="relative" style={{ height }}>
      <ResponsiveContainer>
        <PieChart>
          <Pie data={data} dataKey="value" nameKey="name" innerRadius="62%" outerRadius="88%" paddingAngle={2} stroke="none">
            {data.map((d) => <Cell key={d.name} fill={SEVERITY_COLORS[d.name]} />)}
          </Pie>
          <Tooltip {...tooltip} />
        </PieChart>
      </ResponsiveContainer>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-2xl font-semibold text-white">{total}</span><span className="text-[11px] text-ink-400">open</span>
      </div>
    </div>
  )
}

export function ScoreBars({ insecure, hardened, height = 220 }: { insecure?: number; hardened?: number; height?: number }) {
  if (insecure === undefined && hardened === undefined) return <EmptyState title="No comparison yet" message="Open Security Comparison to evaluate both environments." />
  const data = [{ env: 'Insecure', score: insecure ?? 0 }, { env: 'Hardened', score: hardened ?? 0 }]
  return (
    <div style={{ height }}>
      <ResponsiveContainer>
        <BarChart data={data} layout="vertical" margin={{ left: 10, right: 20 }}>
          <CartesianGrid horizontal={false} stroke="#16213a" />
          <XAxis type="number" domain={[0, 100]} {...axis} />
          <YAxis type="category" dataKey="env" width={70} {...axis} />
          <Tooltip {...tooltip} cursor={{ fill: 'rgba(59,130,246,0.06)' }} />
          <Bar dataKey="score" radius={[0, 6, 6, 0]} barSize={26} animationDuration={900}>
            <Cell fill="#ef4444" /><Cell fill="#22d3ee" />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

export function ScoreHistory({ points, height = 220 }: { points: { scanned_at: string; summary: { insecure: { score: number }; hardened: { score: number } } }[] | undefined; height?: number }) {
  const data = (points ?? []).map((p) => ({ t: new Date(p.scanned_at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }), insecure: p.summary?.insecure?.score, hardened: p.summary?.hardened?.score }))
  if (!data.length) return <EmptyState title="No score history yet" message="Each comparison run is stored in MongoDB and plotted here." />
  return (
    <div style={{ height }}>
      <ResponsiveContainer>
        <LineChart data={data}>
          <CartesianGrid stroke="#16213a" vertical={false} />
          <XAxis dataKey="t" {...axis} /><YAxis domain={[0, 100]} {...axis} width={30} />
          <Tooltip {...tooltip} /><Legend wrapperStyle={{ fontSize: 12 }} />
          <Line type="monotone" dataKey="insecure" stroke="#ef4444" strokeWidth={2} dot={false} />
          <Line type="monotone" dataKey="hardened" stroke="#22d3ee" strokeWidth={2} dot={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}

export function ScanHistoryChart({ scans, height = 220 }: { scans: { environment: string; scanned_at: string; summary: { vulnerabilities: Record<string, number> } }[] | undefined; height?: number }) {
  const data = (scans ?? []).map((s) => ({
    label: `${s.environment} · ${new Date(s.scanned_at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}`,
    ...s.summary.vulnerabilities,
  }))
  if (!data.length) return <EmptyState title="No image scans yet" message="Scan an image with Trivy to start the history." />
  return (
    <div style={{ height }}>
      <ResponsiveContainer>
        <BarChart data={data}>
          <CartesianGrid stroke="#16213a" vertical={false} />
          <XAxis dataKey="label" {...axis} interval={0} tick={{ fontSize: 10 }} /><YAxis {...axis} width={40} />
          <Tooltip {...tooltip} cursor={{ fill: 'rgba(59,130,246,0.06)' }} /><Legend wrapperStyle={{ fontSize: 12 }} />
          {(['critical', 'high', 'medium', 'low'] as const).map((s) => <Bar key={s} dataKey={s} stackId="v" fill={SEVERITY_COLORS[s]} />)}
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
