import { CalendarRange, Layers, Rocket, Share2, Users } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { useAuth } from '@/features/auth/auth-context'

const upcomingModules = [
  {
    icon: CalendarRange,
    title: 'Cronogramas',
    description: 'Criação e edição de cronogramas com tarefas hierárquicas, marcos, dependências e salvamento automático.',
  },
  {
    icon: Layers,
    title: 'Composições',
    description: 'Combinação de dois ou mais cronogramas em uma única linha do tempo para análise de sobreposições.',
  },
  {
    icon: Users,
    title: 'Compartilhamento',
    description: 'Autorização de edição por e-mail, concedida e revogada exclusivamente pelo proprietário.',
  },
]

export function DashboardPage() {
  const { user } = useAuth()
  const metadata = user?.user_metadata ?? {}
  const fullName = typeof metadata.full_name === 'string' ? metadata.full_name : typeof metadata.name === 'string' ? metadata.name : null
  const firstName = (fullName ?? user?.email ?? '').split(/[\s@]/)[0]

  return (
    <div className="space-y-8">
      <section className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <Badge variant="secondary" className="mb-1 gap-1">
            <Rocket aria-hidden="true" />
            Fase 1 — Infraestrutura
          </Badge>
          <h1 className="font-heading text-2xl font-semibold tracking-tight">
            {firstName ? 'Olá, ' + firstName + '!' : 'Bem-vindo(a)!'}
          </h1>
          <p className="text-sm text-muted-foreground">
            A base da plataforma está no ar: autenticação, banco de dados e publicação contínua configurados.
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Share2 className="size-4" aria-hidden="true" />
          <span>
            Sessão iniciada como <span className="font-medium text-foreground">{user?.email}</span>
          </span>
        </div>
      </section>

      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-heading text-sm font-semibold tracking-tight text-muted-foreground uppercase">Próximos módulos</h2>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {upcomingModules.map(({ icon: Icon, title, description }) => (
            <Card key={title} className="bg-background">
              <CardHeader>
                <div className="mb-2 inline-flex size-9 items-center justify-center rounded-lg bg-muted text-foreground">
                  <Icon className="size-4" aria-hidden="true" />
                </div>
                <CardTitle className="flex items-center gap-2">
                  {title}
                  <Badge variant="outline" className="text-[10px] uppercase">
                    Em breve
                  </Badge>
                </CardTitle>
                <CardDescription className="leading-relaxed">{description}</CardDescription>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">
                As telas de gerenciamento serão liberadas nas próximas fases do desenvolvimento.
              </CardContent>
            </Card>
          ))}
        </div>
      </section>
    </div>
  )
}
