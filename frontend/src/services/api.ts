import axios, { AxiosError } from 'axios'
import { useAppStore } from '@/context/appStore'

/** Single axios instance. All calls go to FastAPI via the Vite proxy (/api). */
export const api = axios.create({ baseURL: '/api', timeout: 120_000 })

// The operator token lives only in sessionStorage (entered on the Settings page).
api.interceptors.request.use((config) => {
  const token = useAppStore.getState().token
  if (token) config.headers.set('X-KubeShield-Token', token)
  return config
})

export function errorMessage(err: unknown): string {
  if (err instanceof AxiosError) {
    const detail = (err.response?.data as { detail?: unknown } | undefined)?.detail
    if (typeof detail === 'string') return detail
    if (Array.isArray(detail)) return detail.map((d: { msg?: string }) => d.msg ?? JSON.stringify(d)).join('; ')
    if (err.code === 'ERR_NETWORK') return 'Backend unreachable – is the FastAPI server running on :8000?'
    return err.message
  }
  return err instanceof Error ? err.message : String(err)
}

export function errorStatus(err: unknown): number | undefined {
  return err instanceof AxiosError ? err.response?.status : undefined
}

export async function get<T>(url: string, params?: Record<string, unknown>): Promise<T> {
  return (await api.get<T>(url, { params })).data
}
export async function post<T>(url: string, body?: unknown): Promise<T> {
  return (await api.post<T>(url, body ?? {})).data
}
export async function put<T>(url: string, body?: unknown): Promise<T> {
  return (await api.put<T>(url, body ?? {})).data
}
export async function del<T>(url: string, body?: unknown): Promise<T> {
  return (await api.delete<T>(url, { data: body })).data
}
