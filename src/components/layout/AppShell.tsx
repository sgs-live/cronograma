import { Suspense } from 'react'
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { ChevronDown, LoaderCircle, LogOut } from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { BrandMark } from '@/components/brand/BrandMark'
import { HeaderSlotsProvider, useHeaderSlots } from '@/components/layout/header-slots'
import { useAuth } from '@/features/auth/auth-context'

function getDisplayName(user: { email?: string | null; user_metadata?: Record<string, unknown> } | null): string {
  if (!user) return 'Usuário'
  const metadata = user.user_metadata ?? {}
  const fullName = metadata.full_name ?? metadata.name
  if (typeof fullName === 'string' && fullName.trim()) return fullName.trim()
  return user.email ?? 'Usuário'
}

function getInitials(name: string): string {
  const parts = name
    .split(/[\s@._-]+/)
    .map((part) => part.trim())
    .filter(Boolean)
  if (parts.length === 0) return '?'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}

export function AppShell() {
  return (
    <HeaderSlotsProvider>
      <AppShellFrame />
    </HeaderSlotsProvider>
  )
}

function AppShellFrame() {
  const { user, profile, signOut } = useAuth()
  const { slots } = useHeaderSlots()
  const navigate = useNavigate()
  const location = useLocation()
  const displayName = profile?.display_name?.trim() || getDisplayName(user)
  const email = user?.email ?? ''

  // O editor de cronograma ocupa 100% da viewport: sem largura maxima e sem scroll de pagina.
  const isEditorRoute = /^\/projects\/[^/]+\/?$/.test(location.pathname)
  // A composicao tambem ocupa a viewport inteira (altura e largura): o Gantt
  // usa todo o espaco disponivel em vez de uma faixa fixa e centralizada.
  const isCompositionRoute = /^\/compositions\/[^/]+\/?$/.test(location.pathname)
  const isFullHeightRoute = isEditorRoute || isCompositionRoute

  async function handleSignOut() {
    await signOut()
    navigate('/login', { replace: true })
  }

  return (
    <div
      className={
        isFullHeightRoute ? 'flex h-dvh flex-col overflow-hidden bg-muted/30' : 'flex min-h-svh flex-col bg-muted/30'
      }
    >
      <header className="sticky top-0 z-20 shrink-0 border-b bg-background/90 backdrop-blur">
        <div
          className={
            isFullHeightRoute
              ? 'flex h-14 w-full items-center justify-between gap-4 px-4 sm:px-6'
              : 'mx-auto flex h-14 w-full max-w-[1440px] items-center justify-between gap-4 px-4 sm:px-6'
          }
        >
          {slots.beforeBrand}

          {slots.replaceBrand ? (
            <div className="flex min-w-0 items-center">{slots.replaceBrand}</div>
          ) : (
            <Link to="/" className="flex items-center gap-2.5 rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
              <BrandMark className="size-8" />
              <span className="font-heading text-sm font-semibold tracking-tight">Cronograma</span>
            </Link>
          )}

          <div className="flex-1" />

          {slots.beforeUser ? <div className="flex min-w-0 items-center">{slots.beforeUser}</div> : null}

          <DropdownMenu>
            <DropdownMenuTrigger className="inline-flex items-center gap-2 rounded-lg px-1.5 py-1 text-sm outline-none transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50">
              <span
                className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary"
                aria-hidden="true"
              >
                {getInitials(displayName)}
              </span>
              <span className="hidden min-w-0 flex-col items-start sm:flex">
                <span className="max-w-40 truncate text-left font-medium leading-tight">{displayName}</span>
                {slots.underUserName ? (
                  <span className="text-[0.7rem] leading-tight text-muted-foreground">{slots.underUserName}</span>
                ) : null}
              </span>
              <ChevronDown className="size-4 text-muted-foreground" aria-hidden="true" />
              <span className="sr-only">Abrir menu do usuário</span>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60">
              <DropdownMenuGroup>
                <DropdownMenuLabel className="font-normal">
                  <span className="block truncate text-sm font-medium text-foreground">{displayName}</span>
                  <span className="block truncate text-xs text-muted-foreground">{email}</span>
                </DropdownMenuLabel>
              </DropdownMenuGroup>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={handleSignOut} className="cursor-pointer">
                <LogOut aria-hidden="true" />
                Sair
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>

      <main
        className={
          isFullHeightRoute
            ? 'flex min-h-0 w-full flex-1 flex-col'
            : 'mx-auto w-full max-w-[1440px] flex-1 px-4 py-8 sm:px-6'
        }
      >
        <Suspense
          fallback={
            <div className="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground" role="status">
              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              Carregando...
            </div>
          }
        >
          <Outlet />
        </Suspense>
      </main>
    </div>
  )
}
