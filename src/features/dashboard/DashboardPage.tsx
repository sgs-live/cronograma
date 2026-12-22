import { CalendarRange, Layers, Rocket, Share2, ShieldCheck, Users } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { useAuth } from '@/features/auth/auth-context'

const implementedInPhase2 = [
  {
    icon: ShieldCheck,
    title: 'RLS e permissões no banco',
    description:
      'Todas as tabelas do schema gantt têm Row Level Security: visualização para autenticados, escrita apenas para proprietário ou editores autorizados.',
  },
  {
    icon: Users,
    title: 'Editores por e-mail',
    description:
      'Funções no banco validam o e-mail no Supabase Auth, concedem edição e registram revogação — somente o proprietário administra.',
  },
  {
    icon: Share2,
    title: 'Perfis dos usuários',
    description:
      'Perfis vinculados ao Supabase Auth foram criados e preenchidos para os usuários existentes; o nome de exibição já aparece na plataforma.',
  },
]

const upcomingModules = [
  {
    icon: CalendarRange,
    title: 'Editor Gantt',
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
    description: 'Interface para conceder e revogar editores por e-mail, usando as funções seguras já disponíveis no banco.',
  },
]

export function DashboardPage() {
  const { user, profile } = useAuth()
  const metadata = user?.user_metadata ?? {}
  const metadataName =
    typeof metadata.full_name === 'string'
      ? metadata.full_name
      : typeof metadata.name === 'string'
        ? metadata.name
        : typeof metadata.nome === 'string'
          ? metadata.nome
          : null
  const displayName = profile?.display_name?.trim() || metadataName || user?.email || ''
  const firstName = displayName.split(/[\s@]/)[0]

  return (
    <div className="space-y-8">
      <section className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <Badge variant="secondary" className="mb-1 gap-1">
            <Rocket aria-hidden="true" />
            Fase 2 — Autenticação e permissões
          </Badge>
          <h1 className="font-heading text-2xl font-semibold tracking-tight">
            {firstName ? 'Olá, ' + firstName + '!' : 'Bem-vindo(a)!'}
          </h1>
          <p className="text-sm text-muted-foreground">
            Login, perfis, políticas RLS e autorização de editores por e-mail estão configurados no banco.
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
        <h2 className="mb-3 font-heading text-sm font-semibold tracking-tight text-muted-foreground uppercase">
          Concluído nesta fase
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {implementedInPhase2.map(({ icon: Icon, title, description }) => (
            <Card key={title} className="bg-background">
              <CardHeader>
                <div className="mb-2 inline-flex size-9 items-center justify-center rounded-lg bg-muted text-foreground">
                  <Icon className="size-4" aria-hidden="true" />
                </div>
                <CardTitle>{title}</CardTitle>
                <CardDescription className="leading-relaxed">{description}</CardDescription>
              </CardHeader>
            </Card>
          ))}
        </div>
      </section>

      <section>
        <h2 className="mb-3 font-heading text-sm font-semibold tracking-tight text-muted-foreground uppercase">
          Próximos módulos
        </h2>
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
                Será liberado nas próximas fases do desenvolvimento.
              </CardContent>
            </Card>
          ))}
        </div>
      </section>
    </div>
  )
}
