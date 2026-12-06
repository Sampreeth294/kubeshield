import type { JobSummary, LabEnv, Pod } from '@/types'
import { get, post } from './api'

/* eslint-disable @typescript-eslint/no-explicit-any */
export const kubernetesService = {
  minikube: () => get<any>('/kubernetes/minikube'),
  start: () => post<JobSummary>('/kubernetes/minikube/start'),
  stop: (profile: string) => post<JobSummary>('/kubernetes/minikube/stop', { confirm: profile }),
  cluster: () => get<any>('/kubernetes/cluster'),
  nodes: () => get<any[]>('/kubernetes/nodes'),
  namespaces: () => get<any[]>('/kubernetes/namespaces'),
  pods: (namespace: string) => get<Pod[]>('/kubernetes/pods', { namespace }),
  deployments: (namespace: string) => get<any[]>('/kubernetes/deployments', { namespace }),
  services: (namespace: string) => get<any[]>('/kubernetes/services', { namespace }),
  events: (namespace: string) => get<any[]>('/kubernetes/events', { namespace }),
  yaml: (kind: string, name: string, namespace: string) => get<{ yaml: string }>(`/kubernetes/yaml/${kind}/${name}`, { namespace }),
  logs: (name: string, namespace: string) => get<{ logs: string }>(`/kubernetes/pods/${name}/logs`, { namespace }),
  deploy: (env: LabEnv, source: 'local' | 'dockerhub') => post<JobSummary>(`/kubernetes/deploy/${env}`, { source }),
  remove: (env: LabEnv) => post<JobSummary>(`/kubernetes/delete/${env}`, { confirm: `kubeshield-${env}` }),
  verifyNetworkPolicy: () => post<JobSummary>('/kubernetes/network-policy/verify'),
}
