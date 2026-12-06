import type { Check, Finding, JobSummary, LabEnv, Page, Score } from '@/types'
import { get, post } from './api'

/* eslint-disable @typescript-eslint/no-explicit-any */
export interface AuditResult {
  environment: LabEnv; namespace: string; audited_at: string; deployed: boolean; runtime_available: boolean
  checks: Check[]; score: Score
}

export const securityService = {
  targets: () => get<Record<string, string[]>>('/scanner/targets'),
  scan: (scan_type: string, target: string) => post<JobSummary>('/scanner/scan', { scan_type, target }),
  runAudit: (env: LabEnv) => post<JobSummary>(`/scanner/audit/${env}`),
  audit: (env: LabEnv) => get<AuditResult>(`/scanner/audit/${env}`),
  findings: (params: Record<string, unknown>) => get<Page<Finding>>('/scanner/findings', params),
  findingsSummary: (environment?: string) => get<any>('/scanner/findings/summary', environment ? { environment } : {}),
  history: (params: Record<string, unknown>) => get<Page<any>>('/scanner/history', params),
  scanDetail: (id: string) => get<any>(`/scanner/scans/${id}`),
  // RBAC
  rbac: (env: LabEnv) => get<any>(`/rbac/${env}`),
  permissions: (env: LabEnv) => get<any>(`/rbac/${env}/permissions`),
  rbacManifests: () => get<{ insecure: string; hardened: string }>('/rbac/manifests/all'),
  applyRbac: () => post<JobSummary>('/rbac/apply'),
  // Secrets
  secrets: (env: LabEnv) => get<any>(`/secrets/${env}`),
  configureSecrets: () => post<JobSummary>('/secrets/configure'),
  // SecurityContext
  securityContext: (env: LabEnv) => get<any>(`/security-context/${env}`),
  applySecurityContext: () => post<JobSummary>('/security-context/apply'),
  // Comparison
  compare: () => get<any>('/comparison'),
  scoreHistory: () => get<any[]>('/comparison/history'),
}
