import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  ArrowRight,
  CircleAlert,
  Copy,
  FolderPlus,
  Layers,
  LoaderCircle,
  Plus,
  Search,
  Share2,
  Trash2,
  Users,
} from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useAuth } from '@/features/auth/auth-context'
import { ProjectFormDialog } from '@/features/schedules/components/ProjectFormDialog'
import { ShareDialog } from '@/features/schedules/components/ShareDialog'
import { formatDateTimeBR } from '@/lib/dates'
import { createProject, deleteProject, duplicateProject, listProjects, listSharedProjectIds } from '@/services/projects'
import type { ProjectRole, ProjectWithOwner } from '@/types/domain'

const ROLE_BADGE: Record<ProjectRole, { label: string; variant: 'default' | 'secondary' | 'outline' }> = {
  owner: { label: 'Proprietário', variant: 'default' },
  editor: { label: 'Editor autorizado', variant: 'secondary' },
  viewer: { label: 'Visualização', variant: 'outline' },
}

function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
}

interface ProjectSectionProps {
  title: string
  description: string
  icon: typeof Users
  projects: ProjectWithOwner[]
  role: ProjectRole
  emptyText: string
  currentUserId: string
  duplicatingId: string | null
  onDuplicate: (project: ProjectWithOwner) => void
  onDelete: (project: ProjectWithOwner) => void
  onShare: (project: ProjectWithOwner) => void
}

function ProjectSection({
  title,
  description,
  icon: Icon,
  projects,
  role,
  emptyText,
  currentUserId,
  duplicatingId,
  onDuplicate,
  onDelete,
  onShare,
}: ProjectSectionProps) {
  return (
    <section className="space-y-3">
      <div className="flex items-start gap-2">
        <span className="mt-0.5 inline-flex size-7 shrink-0 items-center justify-center rounded-md bg-muted text-foreground">
          <Icon className="size-4" aria-hidden="true" />
        </span>
        <div>
          <h2 className="font-heading text-base font-semibold tracking-tight">
            {title} <span className="text-sm font-normal text-muted-foreground">({projects.length})</span>
          </h2>
          <p className="text-xs text-muted-foreground">{description}</p>
        </div>
      </div>

      {projects.length === 0 ? (
        <p className="rounded-xl border border-dashed px-4 py-5 text-sm text-muted-foreground">{emptyText}</p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {projects.map((project) => {
            const badge = ROLE_BADGE[role]
            const isOwner = project.owner_id === currentUserId
            const isDuplicating = duplicatingId === project.id
            return (
              <Card key={project.id} className="bg-background">
                <CardHeader>
                  <div className="flex items-start justify-between gap-2">
                    <CardTitle className="min-w-0 break-words">{project.name}</CardTitle>
                    <Badge variant={badge.variant} className="shrink-0">
                      {badge.label}
                    </Badge>
                  </div>
                  <CardDescription className="line-clamp-2 min-h-10 leading-relaxed">
                    {project.description || 'Sem descrição.'}
                  </CardDescription>
                </CardHeader>
                <CardContent className="flex items-end justify-between gap-2">
                  <div className="min-w-0 space-y-0.5">
                    <p className="truncate text-xs text-muted-foreground" title={project.owner?.email ?? undefined}>
                      Proprietário: {project.owner?.display_name ?? '—'}
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      Atualizado em {formatDateTimeBR(project.updated_at)}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-0.5">
                    {isOwner ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        className="text-muted-foreground"
                        aria-label={'Compartilhar cronograma ' + project.name}
                        title="Compartilhar / permissões"
                        onClick={() => onShare(project)}
                      >
                        <Share2 aria-hidden="true" />
                      </Button>
                    ) : null}
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      className="text-muted-foreground"
                      aria-label={'Duplicar cronograma ' + project.name}
                      title="Duplicar (cria uma cópia sua, editável)"
                      onClick={() => onDuplicate(project)}
                      disabled={duplicatingId !== null}
                    >
                      {isDuplicating ? (
                        <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <Copy aria-hidden="true" />
                      )}
                    </Button>
                    {isOwner ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        className="text-muted-foreground hover:text-destructive"
                        aria-label={'Excluir cronograma ' + project.name}
                        title="Excluir cronograma"
                        onClick={() => onDelete(project)}
                      >
                        <Trash2 aria-hidden="true" />
                      </Button>
                    ) : null}
                    <Button size="sm" variant="outline" render={<Link to={'/projects/' + project.id} />}>
                      {role === 'viewer' ? 'Visualizar' : 'Abrir'}
                      <ArrowRight aria-hidden="true" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}
    </section>
  )
}

export function DashboardPage() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const userId = user?.id ?? ''

  const [projects, setProjects] = useState<ProjectWithOwner[]>([])
  const [sharedIds, setSharedIds] = useState<Set<string>>(new Set())
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [createOpen, setCreateOpen] = useState(false)
  const [shareProject, setShareProject] = useState<ProjectWithOwner | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<ProjectWithOwner | null>(null)
  const [isDeleting, setIsDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [duplicatingId, setDuplicatingId] = useState<string | null>(null)

  const reload = async () => {
    const [list, shared] = await Promise.all([listProjects(), listSharedProjectIds(userId)])
    setProjects(list)
    setSharedIds(new Set(shared))
  }

  useEffect(() => {
    if (!userId) return
    let cancelled = false
    Promise.all([listProjects(), listSharedProjectIds(userId)])
      .then(([list, shared]) => {
        if (cancelled) return
        setProjects(list)
        setSharedIds(new Set(shared))
        setIsLoading(false)
      })
      .catch((err: unknown) => {
        if (cancelled) return
        setLoadError(err instanceof Error ? err.message : 'Não foi possível carregar os cronogramas.')
        setIsLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [userId])

  const query = search.trim()
  const normalizedQuery = normalizeSearchText(query)
  const matchesSearch = (project: ProjectWithOwner) => {
    if (!normalizedQuery) return true
    const haystack = [project.name, project.description, project.owner?.display_name ?? '', project.owner?.email ?? '']
    return haystack.some((field) => field && normalizeSearchText(field).includes(normalizedQuery))
  }

  const mine = projects.filter((project) => project.owner_id === userId)
  const sharedWithMe = projects.filter((project) => project.owner_id !== userId && sharedIds.has(project.id))
  const others = projects.filter((project) => project.owner_id !== userId && !sharedIds.has(project.id))

  const mineFiltered = mine.filter(matchesSearch)
  const sharedFiltered = sharedWithMe.filter(matchesSearch)
  const othersFiltered = others.filter(matchesSearch)

  const isEmpty = !isLoading && projects.length === 0
  const hasFilteredResults = mineFiltered.length + sharedFiltered.length + othersFiltered.length > 0
  const noSearchResults = !isLoading && projects.length > 0 && query.length > 0 && !hasFilteredResults
  const searchEmptyText = 'Nenhum cronograma nesta seção corresponde à busca.'

  async function handleDuplicate(project: ProjectWithOwner) {
    setActionError(null)
    setDuplicatingId(project.id)
    try {
      const newId = await duplicateProject(project.id)
      await reload().catch(() => undefined)
      navigate('/projects/' + newId)
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Não foi possível duplicar o cronograma.')
    } finally {
      setDuplicatingId(null)
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return
    setDeleteError(null)
    setIsDeleting(true)
    try {
      await deleteProject(deleteTarget.id)
      setProjects((prev) => prev.filter((project) => project.id !== deleteTarget.id))
      setDeleteTarget(null)
      void reload().catch(() => undefined)
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Não foi possível excluir o cronograma.')
    } finally {
      setIsDeleting(false)
    }
  }

  return (
    <div className="space-y-8">
      <section className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="space-y-1">
          <h1 className="font-heading text-2xl font-semibold tracking-tight">Cronogramas</h1>
          <p className="max-w-2xl text-sm text-muted-foreground">
            Crie e organize cronogramas Gantt. Todos os usuários autenticados podem visualizar e duplicar; a edição do
            original é restrita ao proprietário e aos editores autorizados.
          </p>
        </div>
        <div className="flex w-full flex-col gap-2 sm:flex-row lg:w-auto">
          <div className="relative w-full sm:w-72">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Buscar por nome, descrição ou proprietário"
              className="h-9 pl-8"
              aria-label="Buscar cronogramas"
              disabled={isLoading || isEmpty}
            />
          </div>
          <Button size="lg" onClick={() => setCreateOpen(true)}>
            <Plus aria-hidden="true" />
            Novo cronograma
          </Button>
        </div>
      </section>

      {loadError ? (
        <Alert variant="destructive">
          <CircleAlert aria-hidden="true" />
          <AlertTitle>Erro ao carregar</AlertTitle>
          <AlertDescription>{loadError}</AlertDescription>
        </Alert>
      ) : null}

      {actionError ? (
        <Alert variant="destructive">
          <CircleAlert aria-hidden="true" />
          <AlertTitle>Ação não concluída</AlertTitle>
          <AlertDescription className="flex items-start justify-between gap-3">
            <span>{actionError}</span>
            <button
              type="button"
              onClick={() => setActionError(null)}
              className="shrink-0 text-xs font-medium underline underline-offset-4"
            >
              Fechar
            </button>
          </AlertDescription>
        </Alert>
      ) : null}

      {isLoading ? (
        <p className="flex items-center gap-2 py-10 text-sm text-muted-foreground" role="status">
          <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
          Carregando cronogramas...
        </p>
      ) : isEmpty ? (
        <Card className="bg-background">
          <CardHeader className="items-center py-8 text-center">
            <div className="mb-2 inline-flex size-12 items-center justify-center rounded-full bg-muted text-foreground">
              <FolderPlus className="size-5" aria-hidden="true" />
            </div>
            <CardTitle>Nenhum cronograma ainda</CardTitle>
            <CardDescription className="max-w-md text-center leading-relaxed">
              Comece criando seu primeiro cronograma. Depois você poderá adicionar atividades, subtarefas, marcos e
              dependências na linha do tempo.
            </CardDescription>
            <Button className="mt-3" onClick={() => setCreateOpen(true)}>
              <Plus aria-hidden="true" />
              Criar primeiro cronograma
            </Button>
          </CardHeader>
        </Card>
      ) : noSearchResults ? (
        <Card className="bg-background">
          <CardHeader className="items-center py-8 text-center">
            <div className="mb-2 inline-flex size-12 items-center justify-center rounded-full bg-muted text-foreground">
              <Search className="size-5" aria-hidden="true" />
            </div>
            <CardTitle>Nenhum cronograma encontrado</CardTitle>
            <CardDescription className="max-w-md text-center leading-relaxed">
              Nenhum resultado para “{query}”. Tente outro nome, descrição ou proprietário.
            </CardDescription>
            <Button variant="outline" className="mt-3" onClick={() => setSearch('')}>
              Limpar busca
            </Button>
          </CardHeader>
        </Card>
      ) : (
        <div className="space-y-8">
          <ProjectSection
            title="Meus cronogramas"
            description="Cronogramas criados por você — você pode editar, compartilhar, duplicar e excluir."
            icon={Layers}
            projects={mineFiltered}
            role="owner"
            emptyText={query ? searchEmptyText : 'Você ainda não criou nenhum cronograma.'}
            currentUserId={userId}
            duplicatingId={duplicatingId}
            onDuplicate={(project) => void handleDuplicate(project)}
            onShare={(project) => setShareProject(project)}
            onDelete={(project) => {
              setDeleteError(null)
              setDeleteTarget(project)
            }}
          />
          <ProjectSection
            title="Compartilhados comigo"
            description="Cronogramas de outros usuários em que você foi autorizado a editar."
            icon={Share2}
            projects={sharedFiltered}
            role="editor"
            emptyText={query ? searchEmptyText : 'Nenhum cronograma foi compartilhado com você para edição.'}
            currentUserId={userId}
            duplicatingId={duplicatingId}
            onDuplicate={(project) => void handleDuplicate(project)}
            onShare={() => undefined}
            onDelete={() => undefined}
          />
          <ProjectSection
            title="Demais cronogramas disponíveis"
            description="Cronogramas de outros usuários disponíveis para visualização e duplicação (somente leitura no original)."
            icon={Users}
            projects={othersFiltered}
            role="viewer"
            emptyText={query ? searchEmptyText : 'Nenhum outro cronograma disponível para visualização.'}
            currentUserId={userId}
            duplicatingId={duplicatingId}
            onDuplicate={(project) => void handleDuplicate(project)}
            onShare={() => undefined}
            onDelete={() => undefined}
          />
        </div>
      )}

      {createOpen ? (
        <ProjectFormDialog
          title="Novo cronograma"
          description="Dê um nome e uma descrição. Você será o proprietário e poderá compartilhar a edição depois."
          submitLabel="Criar cronograma"
          initial={{ name: '', description: '' }}
          onSubmit={async (values) => {
            if (!userId) return 'Sessão inválida. Entre novamente.'
            try {
              const created = await createProject(values, userId)
              navigate('/projects/' + created.id)
              return null
            } catch {
              return 'Não foi possível criar o cronograma. Verifique sua conexão e tente novamente.'
            }
          }}
          onClose={() => setCreateOpen(false)}
        />
      ) : null}

      {shareProject ? <ShareDialog project={shareProject} onClose={() => setShareProject(null)} /> : null}

      {deleteTarget ? (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open && !isDeleting) setDeleteTarget(null)
          }}
        >
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Excluir cronograma?</DialogTitle>
              <DialogDescription>
                O cronograma <span className="font-medium text-foreground">{deleteTarget.name}</span>, suas atividades,
                dependências e autorizações de edição serão excluídos permanentemente. Esta ação não pode ser desfeita.
              </DialogDescription>
            </DialogHeader>
            {deleteError ? (
              <Alert variant="destructive">
                <CircleAlert aria-hidden="true" />
                <AlertTitle>Não foi possível excluir</AlertTitle>
                <AlertDescription>{deleteError}</AlertDescription>
              </Alert>
            ) : null}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDeleteTarget(null)} disabled={isDeleting}>
                Cancelar
              </Button>
              <Button type="button" variant="destructive" onClick={() => void handleConfirmDelete()} disabled={isDeleting}>
                {isDeleting ? (
                  <>
                    <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                    Excluindo...
                  </>
                ) : (
                  <>
                    <Trash2 aria-hidden="true" />
                    Excluir cronograma
                  </>
                )}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : null}
    </div>
  )
}
