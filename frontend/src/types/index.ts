export type LabEnv = 'insecure' | 'hardened'
export type CheckStatus = 'pass' | 'fail' | 'unknown'
export type Severity = 'critical' | 'high' | 'medium' | 'low' | 'unknown'

export interface JobSummary {
  id: string
  kind: string
  title: string
  actor: string
  environment: string | null
  status: 'running' | 'succeeded' | 'failed'
  created_at: string
  finished_at: string | null
  result: Record<string, unknown> | null
  error: string | null
  line_count: number
}

export interface JobLine { t: string; stream: 'stdout' | 'stderr' | 'system'; line: string }

export interface Page<T> { items: T[]; total: number; page: number; page_size: number; pages: number }

export interface IntegrationStatus {
  status: string
  version?: string | null
  error?: string
  [key: string]: unknown
}

export interface Integrations {
  docker: IntegrationStatus
  dockerhub: IntegrationStatus & { username?: string | null; logged_in?: boolean; username_configured?: boolean; plaintext_credentials?: boolean; credential_store?: string | null }
  minikube: IntegrationStatus & { profile?: string }
  kubernetes: IntegrationStatus & { server?: string; client?: string; context?: string }
  git: IntegrationStatus & { branch?: string; remotes?: string[]; github?: boolean }
  ansible: IntegrationStatus
  trivy: IntegrationStatus
  mongodb: IntegrationStatus & { database?: string; server_version?: string; collections?: Record<string, number> }
}

export interface Check {
  id: string
  category: string
  title: string
  severity: Exclude<Severity, 'unknown'>
  status: CheckStatus
  evidence: string
  recommendation: string
  verification: string
}

export interface Score { score: number; passed: number; failed: number; unknown: number; total: number; method: string }

export interface Pod {
  name: string; namespace: string; status: string; phase: string; ready: string; images: string[]
  restarts: number; node: string; pod_ip?: string; created: string; service_account?: string
}

export interface Finding {
  id: string; fingerprint: string; environment: string; source: string; scope: string; kind: string
  category: string; severity: Severity; rule_id: string; title: string; description: string
  recommendation: string; resource: string; package?: string; installed_version?: string
  fixed_version?: string; references?: string[]; status: string; detected_at: string; last_seen_at: string
}

export interface ImageInfo {
  ref: string; id: string; repo_tags: string[]; repo_digests: string[]; created: string; size_bytes: number
  base_image: string | null; user: string; runs_as_root: boolean; env: { name: string; value: string; sensitive: boolean }[]
  secrets_in_env: string[]; exposed_ports: string[]; cmd: string[] | null; healthcheck: boolean; layers: number
  labels: Record<string, string>
  os?: string
  architecture?: string
}

export interface CommandResult {
  command: string; exit_code: number; stdout: string; stderr: string; duration_ms: number; timed_out: boolean; status: string
}

export interface SystemEvent {
  id: string; timestamp: string; event_type: string; level: 'info' | 'warning' | 'error'; message: string
  actor: string; environment: string | null; job_id: string | null; details: Record<string, unknown>
}
