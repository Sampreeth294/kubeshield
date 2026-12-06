import { AnimatePresence, motion } from 'framer-motion'
import { Outlet, useLocation } from 'react-router-dom'
import { useJobWatcher } from '@/hooks/useJobWatcher'
import { Toaster } from '../common/Toaster'
import { JobDrawer } from '../terminal/JobDrawer'
import { Sidebar } from './Sidebar'
import { Topbar } from './Topbar'

export function AppLayout() {
  const location = useLocation()
  useJobWatcher()
  return (
    <div className="flex min-h-screen">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar />
        <AnimatePresence mode="wait">
          <motion.main key={location.pathname} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18 }} className="mx-auto w-full max-w-[1500px] flex-1 space-y-6 px-4 py-6 lg:px-8">
            <Outlet />
          </motion.main>
        </AnimatePresence>
      </div>
      <JobDrawer />
      <Toaster />
    </div>
  )
}
