import { lazy } from 'react'
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AppShell } from '@/components/layout/AppShell'
import { GuestOnly } from '@/features/auth/GuestOnly'
import { LoginPage } from '@/features/auth/LoginPage'
import { ForgotPasswordPage } from '@/features/auth/ForgotPasswordPage'
import { ResetPasswordPage } from '@/features/auth/ResetPasswordPage'
import { RequireAuth } from '@/features/auth/RequireAuth'
import { DashboardPage } from '@/features/dashboard/DashboardPage'

// Telas que carregam o SVAR Gantt são carregadas sob demanda (code splitting).
const SchedulePage = lazy(() =>
  import('@/features/schedules/SchedulePage').then((module) => ({ default: module.SchedulePage })),
)
const CompositionPage = lazy(() =>
  import('@/features/compositions/CompositionPage').then((module) => ({ default: module.CompositionPage })),
)

/**
 * HashRouter para compatibilidade com GitHub Pages:
 * todas as rotas vivem após #, evitando 404 em recarregamentos.
 */
export function AppRouter() {
  return (
    <HashRouter>
      <Routes>
        <Route
          path="/login"
          element={
            <GuestOnly>
              <LoginPage />
            </GuestOnly>
          }
        />
        <Route
          path="/forgot-password"
          element={
            <GuestOnly>
              <ForgotPasswordPage />
            </GuestOnly>
          }
        />
        <Route path="/reset-password" element={<ResetPasswordPage />} />

        <Route element={<RequireAuth />}>
          <Route element={<AppShell />}>
            <Route path="/" element={<DashboardPage />} />
            <Route path="/projects/:projectId" element={<SchedulePage />} />
            <Route path="/compositions/:compositionId" element={<CompositionPage />} />
          </Route>
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </HashRouter>
  )
}
