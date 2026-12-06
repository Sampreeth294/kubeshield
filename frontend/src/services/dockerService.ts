import type { CommandResult, ImageInfo, JobSummary, LabEnv } from '@/types'
import { get, post } from './api'

/* eslint-disable @typescript-eslint/no-explicit-any */
export const dockerService = {
  status: () => get<any>('/docker/status'),
  images: () => get<{ local: any[]; records: any[] }>('/docker/images'),
  inspect: (env: LabEnv) => get<ImageInfo>(`/docker/images/${env}`),
  history: (env: LabEnv) => get<any[]>(`/docker/images/${env}/history`),
  dockerfile: (env: LabEnv) => get<{ path: string; content: string }>(`/docker/dockerfile/${env}`),
  build: (env: LabEnv) => post<JobSummary>(`/docker/build/${env}`),
  run: (env: LabEnv) => post<JobSummary>(`/docker/run/${env}`),
  stop: (env: LabEnv) => post<CommandResult>(`/docker/stop/${env}`),
  containers: () => get<any[]>('/docker/containers'),
  cleanup: () => post<any>('/docker/containers/cleanup', { confirm: 'remove-lab-containers' }),
  // DockerHub
  hubStatus: () => get<any>('/dockerhub/status'),
  hubRepository: () => get<any>('/dockerhub/repository'),
  hubTag: (env: LabEnv) => post<CommandResult>(`/dockerhub/tag/${env}`),
  hubPush: (env: LabEnv) => post<JobSummary>(`/dockerhub/push/${env}`),
  hubPull: (env: LabEnv) => post<JobSummary>(`/dockerhub/pull/${env}`),
}
