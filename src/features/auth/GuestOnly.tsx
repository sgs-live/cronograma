import type { ReactNode } from 'react'
import { Navigate } from 'react-router-dom'
import { FullScreenLoader } from '@/components/layout/FullScreenLoader'
import { useAuth } from './auth-context'

/** Mantém o usuário já autenticado fora das telas de login/recuperação. */
export function GuestOnly({ children }: { children: ReactNode }) {
  const { session, isLoading, isRecovery } = useAuth()

  if (isLoading) {
    return <FullScreenLoader label="Verificando sessão..." />
  }

  if (session && !isRecovery) {
    return <Navigate to="/" replace />
  }

  return <>{children}</>
}
