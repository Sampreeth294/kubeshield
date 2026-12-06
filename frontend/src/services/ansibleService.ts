import type { JobSummary, Page } from '@/types'
import { get, post } from './api'

/* eslint-disable @typescript-eslint/no-explicit-any */
export interface Playbook {
  name: string; order: number | null; description: string; environment: string; tasks: number; content: string
  last_run?: { status: string; started_at: string; duration_s?: number } | null
}

export const ansibleService = {
  playbooks: () => get<Playbook[]>('/ansible/playbooks'),
  run: (playbook: string) => post<JobSummary>('/ansible/run', { playbook }),
  harden: () => post<JobSummary>('/ansible/harden', { confirm: 'HARDEN' }),
  executions: (params: Record<string, unknown>) => get<Page<any>>('/ansible/executions', params),
  execution: (id: string) => get<any>(`/ansible/executions/${id}`),
  verification: () => get<any>('/ansible/verification'),
}
