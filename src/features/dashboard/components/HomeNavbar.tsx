import { BRAND } from '@/components/brand/brand'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

interface HomeNavbarProps {
  displayName: string
  email: string
  initials: string
  onSignOut: () => void
}

/**
 * Navbar de 51 px: a marca à esquerda e o menu do usuário à direita.
 *
 * A criação de cronograma não fica aqui: ela mora no rail, junto das demais
 * ações de criação.
 */
export function HomeNavbar({ displayName, email, initials, onSignOut }: HomeNavbarProps) {
  return (
    <header className="bm-navbar">
      <div className="bm-brand">
        <div className="bm-brand-mark" aria-hidden="true">
          <span>
            <img src={BRAND.icon} alt="" width={22} height={22} />
          </span>
        </div>
        <span className="bm-brand-name">Gantty</span>
      </div>

      <DropdownMenu>
        <DropdownMenuTrigger
          className="bm-avatar"
          aria-label={'Menu do usuário ' + displayName}
          title={displayName}
        >
          {initials}
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-60">
          <DropdownMenuGroup>
            <DropdownMenuLabel className="font-normal">
              <span className="block truncate text-sm font-medium text-foreground">{displayName}</span>
              <span className="block truncate text-xs text-muted-foreground">{email}</span>
            </DropdownMenuLabel>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={onSignOut} className="cursor-pointer">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
              <polyline points="16 17 21 12 16 7" />
              <line x1="21" x2="9" y1="12" y2="12" />
            </svg>
            Sair
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </header>
  )
}
