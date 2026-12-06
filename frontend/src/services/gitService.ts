import type { JobSummary } from '@/types'
import { get, post } from './api'

/* eslint-disable @typescript-eslint/no-explicit-any */
export const gitService = {
  status: () => get<any>('/git/status'),
  commits: (limit = 30) => get<any[]>('/git/commits', { limit }),
  stage: (paths: string[]) => post<{ staged: string[] }>('/git/stage', { paths }),
  commit: (message: string) => post<any>('/git/commit', { message, confirm: true }),
  push: (branch: string) => post<JobSummary>('/git/push', { confirm: branch }),
}
