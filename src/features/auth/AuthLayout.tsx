import type { CSSProperties, ReactNode } from 'react'
import { Logo } from '@/components/brand/Logo'

interface AuthLayoutProps {
  title: string
  description?: string
  children: ReactNode
}

/**
 * Entrada do sistema, no padrão do mock A do kit de marca.
 *
 * Fundo escuro com grade vertical, marca no alto à esquerda, a promessa do
 * produto à esquerda com a linha do tempo ao fundo, e o cartão de acesso à
 * direita. A autenticação é a mesma; o que muda aqui é o cenário.
 */
export function AuthLayout({ title, description, children }: AuthLayoutProps) {
  return (
    <div className="gt-page">
      <div className="gt-logo">
        <Logo size={34} />
      </div>

      <div className="gt-hero">
        <h2 className="gt-headline">Todos os seus projetos na mesma linha do tempo.</h2>
        <p className="gt-sub">Planeje atividades, acompanhe o progresso e compare cronogramas.</p>
      </div>

      <div className="gt-chart" aria-hidden="true">
        <span className="gt-bar" style={{ '--c': '#2563eb', left: '8%', width: '30%', top: '5%' } as CSSProperties} />
        <span
          className="gt-bar"
          style={{ '--c': '#7c3aed', left: '26%', width: '52%', top: '27%', animationDelay: '.15s' } as CSSProperties}
        />
        <span
          className="gt-bar"
          style={{ '--c': '#f5bd4f', left: '48%', width: '34%', top: '49%', animationDelay: '.3s' } as CSSProperties}
        />
        <span
          className="gt-bar"
          style={{ '--c': '#0e9f8a', left: '66%', width: '22%', top: '71%', animationDelay: '.45s' } as CSSProperties}
        />
        <span
          className="gt-bar"
          style={{ '--c': '#e5576b', left: '74%', width: '26%', top: '93%', animationDelay: '.6s' } as CSSProperties}
        />
        <span className="gt-today" />
      </div>

      <div className="gt-card-wrap">
        <div className="gt-card">
          <h1 className="gt-card-title">{title}</h1>
          {description ? <p className="gt-card-desc">{description}</p> : null}
          {children}
        </div>
      </div>
    </div>
  )
}
