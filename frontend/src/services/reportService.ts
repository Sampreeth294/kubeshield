import type { JobSummary, Page } from '@/types'
import { del, get, post } from './api'

/* eslint-disable @typescript-eslint/no-explicit-any */
export const reportService = {
  list: (page = 1) => get<Page<any>>('/reports', { page }),
  generate: () => post<JobSummary>('/reports/generate'),
  get: (id: string) => get<any>(`/reports/${id}`),
  downloadUrl: (id: string, fmt: 'pdf' | 'json') => `/api/reports/${id}/download/${fmt}`,
  remove: (id: string) => del<any>(`/reports/${id}`, { confirm: id }),
}
