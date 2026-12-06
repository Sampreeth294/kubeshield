import {
  Activity, Boxes, Container, FileBarChart2, GitBranch, GitCompareArrows, KeyRound, LayoutDashboard, Lock,
  Package, Radar, Settings, ShieldCheck, UsersRound, Workflow, type LucideIcon,
} from 'lucide-react'

export interface NavItem { path: string; label: string; icon: LucideIcon; group: string; description: string }

export const NAV: NavItem[] = [
  { path: '/', label: 'Overview', icon: LayoutDashboard, group: 'Monitor', description: 'Integration health and security posture' },
  { path: '/docker', label: 'Docker Security', icon: Container, group: 'Build', description: 'Build, inspect and compare lab images' },
  { path: '/dockerhub', label: 'DockerHub Registry', icon: Package, group: 'Build', description: 'Publish and pull images' },
  { path: '/kubernetes', label: 'Kubernetes Cluster', icon: Boxes, group: 'Run', description: 'Minikube resources and deployments' },
  { path: '/scanner', label: 'Security Scanner', icon: Radar, group: 'Secure', description: 'Trivy and configuration audits' },
  { path: '/rbac', label: 'RBAC Management', icon: UsersRound, group: 'Secure', description: 'Roles, bindings and permissions' },
  { path: '/secrets', label: 'Secrets Management', icon: KeyRound, group: 'Secure', description: 'Secret metadata and access' },
  { path: '/security-context', label: 'SecurityContext', icon: Lock, group: 'Secure', description: 'Pod and container hardening' },
  { path: '/ansible', label: 'Ansible Automation', icon: Workflow, group: 'Automate', description: 'Hardening playbooks' },
  { path: '/git', label: 'Git Repository', icon: GitBranch, group: 'Automate', description: 'Version control' },
  { path: '/comparison', label: 'Security Comparison', icon: GitCompareArrows, group: 'Report', description: 'Insecure vs hardened' },
  { path: '/reports', label: 'Audit Reports', icon: FileBarChart2, group: 'Report', description: 'PDF and JSON reports' },
  { path: '/activity', label: 'Activity History', icon: Activity, group: 'Report', description: 'Timeline from MongoDB' },
  { path: '/settings', label: 'Settings', icon: Settings, group: 'System', description: 'Lab configuration' },
]

export const BRAND_ICON = ShieldCheck
