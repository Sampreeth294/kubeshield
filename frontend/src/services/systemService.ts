import type { Integrations, JobLine, JobSummary, Page, SystemEvent } from '@/types'
import { get, put } from './api'

/* eslint-disable @typescript-eslint/no-explicit-any */
export const systemService = {
  overview: () => get<any>('/system/overview'),
  integrations: () => get<Integrations>('/system/integrations'),
  mongodb: () => get<any>('/system/mongodb'),
  settings: () => get<any>('/system/settings'),
  updateSettings: (body: Record<string, unknown>) => put<any>('/system/settings', body),
  whoami: () => get<{ operator: string; authorised: boolean }>('/system/whoami'),
  jobs: () => get<JobSummary[]>('/jobs'),
  job: (id: string) => get<JobSummary & { lines: JobLine[] }>(`/jobs/${id}`),
  events: (params: Record<string, unknown>) => get<Page<SystemEvent>>('/history/events', params),
  eventTypes: () => get<string[]>('/history/event-types'),
  collections: () => get<{ name: string; count: number }[]>('/history/collections'),
  collection: (name: string, page = 1) => get<Page<any>>(`/history/collections/${name}`, { page }),
}
