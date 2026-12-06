import { useCallback, useEffect, useRef, useState } from 'react'
import { useAppStore } from '@/context/appStore'
import { errorMessage, errorStatus } from '@/services/api'

export interface ApiState<T> {
  data: T | undefined
  error: string | null
  status: number | undefined
  loading: boolean
  reload: () => void
}

/**
 * Fetches real data from FastAPI. Re-fetches when `deps` change, when the global
 * refresh button is pressed, and optionally on an interval (live updates).
 */
export function useApi<T>(fn: () => Promise<T>, deps: unknown[] = [], options: { interval?: number; enabled?: boolean } = {}): ApiState<T> {
  const { interval, enabled = true } = options
  const refreshKey = useAppStore((s) => s.refreshKey)
  const [data, setData] = useState<T>()
  const [error, setError] = useState<string | null>(null)
  const [status, setStatus] = useState<number>()
  const [loading, setLoading] = useState(enabled)
  const [tick, setTick] = useState(0)
  const fnRef = useRef(fn)
  fnRef.current = fn

  const reload = useCallback(() => setTick((t) => t + 1), [])

  useEffect(() => {
    if (!enabled) return
    let alive = true
    setLoading(true)
    fnRef.current()
      .then((d) => { if (alive) { setData(d); setError(null); setStatus(200) } })
      .catch((e) => { if (alive) { setError(errorMessage(e)); setStatus(errorStatus(e)) } })
      .finally(() => alive && setLoading(false))
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, refreshKey, tick, enabled])

  useEffect(() => {
    if (!interval || !enabled) return
    const id = setInterval(() => {
      fnRef.current().then((d) => { setData(d); setError(null) }).catch((e) => setError(errorMessage(e)))
    }, interval)
    return () => clearInterval(id)
  }, [interval, enabled])

  return { data, error, status, loading, reload }
}
