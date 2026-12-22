import type { ReactNode } from 'react'
import { CalendarRange, Layers, ShieldCheck } from 'lucide-react'
import { BrandMark } from '@/components/brand/BrandMark'

interface AuthLayoutProps {
  title: string
  description?: string
  children: ReactNode
}

const highlights = [
  {
    icon: CalendarRange,
    title: 'Cronogramas Gantt',
    description: 'Atividades, subtarefas, marcos e dependências na mesma linha do tempo.',
  },
  {
    icon: Layers,
    title: 'Composições',
    description: 'Combine vários cronogramas em uma única visualização para analisar sobreposições.',
  },
  {
    icon: ShieldCheck,
    title: 'Permissões controladas',
    description: 'Visualização para todos os usuários autenticados e edição autorizada pelo proprietário.',
  },
]

const previewBars = [
  { width: 'w-2/5', offset: 'ml-0', color: 'bg-sky-400' },
  { width: 'w-1/3', offset: 'ml-[18%]', color: 'bg-emerald-400' },
  { width: 'w-1/2', offset: 'ml-[8%]', color: 'bg-amber-400' },
  { width: 'w-1/4', offset: 'ml-[42%]', color: 'bg-violet-400' },
  { width: 'w-2/5', offset: 'ml-[22%]', color: 'bg-rose-400' },
]

function TimelinePreview() {
  return (
    <div
      className="relative w-full max-w-md overflow-hidden rounded-xl border border-white/10 bg-white/5 p-4 shadow-2xl backdrop-blur"
      aria-hidden="true"
    >
      <div className="mb-3 flex items-center justify-between">
        <div className="h-2.5 w-28 rounded-full bg-white/25" />
        <div className="flex gap-1.5">
          <span className="h-2 w-2 rounded-full bg-white/20" />
          <span className="h-2 w-2 rounded-full bg-white/20" />
          <span className="h-2 w-2 rounded-full bg-white/20" />
        </div>
      </div>
      <div className="grid grid-cols-[36%_1fr] gap-4">
        <div className="space-y-3">
          {previewBars.map((_, index) => (
            <div key={index} className="h-2.5 rounded-full bg-white/15" style={{ width: index % 2 === 0 ? '85%' : '65%' }} />
          ))}
        </div>
        <div className="relative space-y-3 border-l border-white/10 pl-3">
          {previewBars.map((bar, index) => (
            <div key={index} className="flex h-2.5 items-center">
              <div className={bar.offset + ' h-2.5 ' + bar.width + ' rounded-full ' + bar.color} />
            </div>
          ))}
          <div className="pointer-events-none absolute inset-y-0 left-1/3 w-px bg-white/20" />
        </div>
      </div>
    </div>
  )
}

export function AuthLayout({ title, description, children }: AuthLayoutProps) {
  return (
    <div className="grid min-h-svh lg:grid-cols-[1.05fr_1fr]">
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-slate-950 p-10 text-slate-50 lg:flex">
        <div
          className="pointer-events-none absolute -left-24 -top-24 size-96 rounded-full bg-sky-500/20 blur-3xl"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -bottom-32 -right-16 size-96 rounded-full bg-indigo-500/20 blur-3xl"
          aria-hidden="true"
        />

        <div className="relative flex items-center gap-3">
          <BrandMark className="bg-white text-slate-950" />
          <span className="font-heading text-base font-semibold tracking-tight">Cronograma</span>
        </div>

        <div className="relative space-y-8">
          <div className="space-y-3">
            <h1 className="font-heading text-3xl font-semibold tracking-tight text-balance">
              Planejamento visual, do seu jeito.
            </h1>
            <p className="max-w-md text-sm leading-relaxed text-slate-300">
              Crie cronogramas Gantt, acompanhe o progresso das atividades e combine projetos independentes em uma única
              linha do tempo.
            </p>
          </div>
          <TimelinePreview />
        </div>

        <ul className="relative space-y-4">
          {highlights.map(({ icon: Icon, title: itemTitle, description: itemDescription }) => (
            <li key={itemTitle} className="flex gap-3">
              <span className="mt-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-white/10">
                <Icon className="size-4" aria-hidden="true" />
              </span>
              <div>
                <p className="text-sm font-medium">{itemTitle}</p>
                <p className="text-xs leading-relaxed text-slate-400">{itemDescription}</p>
              </div>
            </li>
          ))}
        </ul>
      </aside>

      <main className="flex flex-col bg-background">
        <div className="flex items-center gap-2.5 p-6 lg:hidden">
          <BrandMark />
          <span className="font-heading text-base font-semibold tracking-tight">Cronograma</span>
        </div>
        <div className="flex flex-1 items-center justify-center px-6 py-8">
          <div className="w-full max-w-sm">
            <div className="mb-6 space-y-1.5">
              <h2 className="font-heading text-2xl font-semibold tracking-tight">{title}</h2>
              {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
            </div>
            {children}
          </div>
        </div>
        <footer className="px-6 py-5 text-center text-xs text-muted-foreground">
          Acesso restrito a usuários cadastrados.
        </footer>
      </main>
    </div>
  )
}
