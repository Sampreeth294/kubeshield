import { useCallback, useState } from 'react'
import { useAppStore } from '@/context/appStore'
import { errorMessage } from '@/services/api'
import type { JobSummary } from '@/types'

/**
 * Starts a backend operation. Long operations return a job, which is tracked
 * globally (live WebSocket log, toast on completion). Short operations resolve
 * directly and show their own toast.
 */
export function useOperation() {
  const trackJob = useAppStore((s) => s.trackJob)
  const openDrawer = useAppStore((s) => s.openDrawer)
  const toast = useAppStore((s) => s.toast)
  const [pending, setPending] = useState<string | null>(null)

  const startJob = useCallback(
    async (key: string, fn: () => Promise<JobSummary>, opts: { openLog?: boolean } = {}) => {
      setPending(key)
      try {
        const job = await fn()
        trackJob(job)
        if (opts.openLog !== false) openDrawer(job.id)
        toast({ kind: 'progress', title: 'Operation in progress', message: job.title })
        return job
      } catch (e) {
        toast({ kind: 'error', title: 'Operation failed', message: errorMessage(e) })
        return null
      } finally {
        setPending(null)
      }
    },
    [trackJob, openDrawer, toast],
  )

  const call = useCallback(
    async <T,>(key: string, fn: () => Promise<T>, success?: string) => {
      setPending(key)
      try {
        const result = await fn()
        if (success) toast({ kind: 'success', title: 'Operation verified successfully', message: success })
        return result
      } catch (e) {
        toast({ kind: 'error', title: 'Operation failed', message: errorMessage(e) })
        return null
      } finally {
        setPending(null)
      }
    },
    [toast],
  )

  return { startJob, call, pending }
}
