import { lazy, Suspense } from 'react'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { SkeletonRows } from '@/components/common/Feedback'
import { AppLayout } from '@/components/layout/AppLayout'

const Overview = lazy(() => import('@/pages/Overview'))
const DockerSecurity = lazy(() => import('@/pages/DockerSecurity'))
const DockerHub = lazy(() => import('@/pages/DockerHub'))
const Kubernetes = lazy(() => import('@/pages/Kubernetes'))
const SecurityScanner = lazy(() => import('@/pages/SecurityScanner'))
const RBAC = lazy(() => import('@/pages/RBAC'))
const Secrets = lazy(() => import('@/pages/Secrets'))
const SecurityContext = lazy(() => import('@/pages/SecurityContext'))
const Ansible = lazy(() => import('@/pages/Ansible'))
const GitRepository = lazy(() => import('@/pages/GitRepository'))
const Comparison = lazy(() => import('@/pages/Comparison'))
const Reports = lazy(() => import('@/pages/Reports'))
const Activity = lazy(() => import('@/pages/Activity'))
const Settings = lazy(() => import('@/pages/Settings'))
const NotFound = lazy(() => import('@/pages/NotFound'))

const routes = [
  ['/', Overview], ['/docker', DockerSecurity], ['/dockerhub', DockerHub], ['/kubernetes', Kubernetes],
  ['/scanner', SecurityScanner], ['/rbac', RBAC], ['/secrets', Secrets], ['/security-context', SecurityContext],
  ['/ansible', Ansible], ['/git', GitRepository], ['/comparison', Comparison], ['/reports', Reports],
  ['/activity', Activity], ['/settings', Settings],
] as const

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<AppLayout />}>
          {routes.map(([path, Page]) => (
            <Route key={path} path={path} element={<Suspense fallback={<SkeletonRows rows={8} />}><Page /></Suspense>} />
          ))}
          <Route path="*" element={<Suspense fallback={null}><NotFound /></Suspense>} />
        </Route>
      </Routes>
    </BrowserRouter>
  )
}
