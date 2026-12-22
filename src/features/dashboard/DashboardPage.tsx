import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowRight, CircleAlert, FolderPlus, Layers, LoaderCircle, Plus, Share2, Trash2, Users } from 'lucide-react'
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
import { useAuth } from '@/features/auth/auth-context'
import { createProject, deleteProject, listProjects, listSharedProjectIds } from '@/services/projects'
import type { ProjectRole, ProjectWithOwner } from '@/types/domain'
import { ProjectFormDialog } from '@/features/schedules/components/ProjectFormDialog'

const ROLE_BADGE: Record<ProjectRole, { label: string; variant: 'default' | 'secondary' | 'outline' }> = {
  owner: { label: 'Proprietário', variant: 'default' },
  editor: { label: 'Editor autorizado', variant: 'secondary' },
  viewer: { label: 'Visualização', variant: 'outline' },
}

interface ProjectSectionProps {
  title: string
  description: string
  icon: typeof Users
  projects: ProjectWithOwner[]
  role: ProjectRole
  emptyText: string
  currentUserId: string
  onDelete: (project: ProjectWithOwner) => void
}

function ProjectSection({ title, description, icon: Icon, projects, role, emptyText, currentUserId, onDelete }: ProjectSectionProps) {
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
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {projects.map((project) => {
            const badge = ROLE_BADGE[role]
            const isOwner = project.owner_id === currentUserId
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
                <CardContent className="flex items-center justify-between gap-2">
                  <span className="truncate text-xs text-muted-foreground" title={project.owner?.email ?? undefined}>
                    Proprietário: {project.owner?.display_name ?? '—'}
                  </span>
                  <div className="flex shrink-0 items-center gap-1">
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
                      Abrir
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
  const [createOpen, setCreateOpen] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<ProjectWithOwner | null>(null)
  const [isDeleting, setIsDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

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

  const mine = projects.filter((project) => project.owner_id === userId)
  const sharedWithMe = projects.filter((project) => project.owner_id !== userId && sharedIds.has(project.id))
  const others = projects.filter((project) => project.owner_id !== userId && !sharedIds.has(project.id))
  const isEmpty = !isLoading && projects.length === 0

  return (
    <div className="space-y-8">
      <section className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <h1 className="font-heading text-2xl font-semibold tracking-tight">Cronogramas</h1>
          <p className="max-w-2xl text-sm text-muted-foreground">
            Crie e organize cronogramas Gantt. Todos os usuários autenticados podem visualizar; a edição é restrita ao
            proprietário e aos editores autorizados.
          </p>
        </div>
        <Button size="lg" onClick={() => setCreateOpen(true)}>
          <Plus aria-hidden="true" />
          Novo cronograma
        </Button>
      </section>

      {loadError ? (
        <Alert variant="destructive">
          <CircleAlert aria-hidden="true" />
          <AlertTitle>Erro ao carregar</AlertTitle>
          <AlertDescription>{loadError}</AlertDescription>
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
      ) : (
        <div className="space-y-8">
          <ProjectSection
            title="Meus cronogramas"
            description="Cronogramas criados por você — você pode editar, compartilhar e excluir."
            icon={Layers}
            projects={mine}
            role="owner"
            emptyText="Você ainda não criou nenhum cronograma."
            currentUserId={userId}
            onDelete={(project) => {
              setDeleteError(null)
              setDeleteTarget(project)
            }}
          />
          <ProjectSection
            title="Compartilhados comigo"
            description="Cronogramas de outros usuários em que você foi autorizado a editar."
            icon={Share2}
            projects={sharedWithMe}
            role="editor"
            emptyText="Nenhum cronograma foi compartilhado com você para edição."
            currentUserId={userId}
            onDelete={() => undefined}
          />
          <ProjectSection
            title="Demais cronogramas disponíveis"
            description="Cronogramas de outros usuários disponíveis para visualização (somente leitura)."
            icon={Users}
            projects={others}
            role="viewer"
            emptyText="Nenhum outro cronograma disponível para visualização."
            currentUserId={userId}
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
