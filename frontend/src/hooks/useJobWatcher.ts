import { useEffect, useRef } from 'react'
import { useAppStore } from '@/context/appStore'
import type { JobSummary } from '@/types'

/** Opens one WebSocket per running job and feeds lines/completion into the store. */
export function useJobWatcher() {
  const jobs = useAppStore((s) => s.jobs)
  const sockets = useRef<Record<string, WebSocket>>({})

  useEffect(() => {
    const { appendLine, finishJob, toast, refresh } = useAppStore.getState()
    for (const [id, job] of Object.entries(jobs)) {
      if (job.summary.status !== 'running' || sockets.current[id]) continue
      const proto = window.location.protocol === 'https:' ? 'wss' : 'ws'
      const ws = new WebSocket(`${proto}://${window.location.host}/api/jobs/${id}/ws`)
      sockets.current[id] = ws
      ws.onmessage = (ev) => {
        const msg = JSON.parse(ev.data)
        if (msg.type === 'line') appendLine(id, { t: msg.t, stream: msg.stream, line: msg.line })
        if (msg.type === 'end') {
          finishJob(id, { status: msg.status, error: msg.error, result: msg.result, finished_at: new Date().toISOString() } as Partial<JobSummary>)
          if (msg.status === 'succeeded') toast({ kind: 'success', title: 'Operation verified successfully', message: job.summary.title })
          else toast({ kind: 'error', title: 'Operation failed', message: msg.error ?? job.summary.title })
          refresh()
          ws.close()
        }
        if (msg.type === 'error') finishJob(id, { status: 'failed', error: msg.error })
      }
      ws.onerror = () => appendLine(id, { t: new Date().toISOString(), stream: 'stderr', line: 'WebSocket connection error' })
      ws.onclose = () => { delete sockets.current[id] }
    }
  }, [jobs])

  useEffect(() => () => Object.values(sockets.current).forEach((s) => s.close()), [])
}

/** Latest tracked job of a given kind (e.g. to show its log inline on a page). */
export function useLatestJob(predicate: (j: JobSummary) => boolean) {
  const jobs = useAppStore((s) => s.jobs)
  const list = Object.values(jobs).filter((j) => predicate(j.summary))
  list.sort((a, b) => b.summary.created_at.localeCompare(a.summary.created_at))
  return list[0]
}
