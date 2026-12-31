import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ChartGantt, CircleAlert, FolderPlus, LoaderCircle, Trash2 } from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useAuth } from '@/features/auth/auth-context'
import { CompositionCreateDialog } from '@/features/compositions/components/CompositionCreateDialog'
import { CompositionShareDialog } from '@/features/compositions/components/CompositionShareDialog'
import { ProjectFormDialog } from '@/features/schedules/components/ProjectFormDialog'
import { ShareDialog } from '@/features/schedules/components/ShareDialog'
import { createComposition, deleteComposition, translateCompositionError } from '@/services/compositions'
import { createProject, deleteProject, duplicateProject } from '@/services/projects'
import type { CompositionWithOwner, ProjectWithOwner } from '@/types/domain'
import { CompositionCard } from './components/CompositionCard'
import { HomeEmpty } from './components/HomeEmpty'
import { HomeHeader } from './components/HomeHeader'
import { HomeNavbar } from './components/HomeNavbar'
import { HomeRail } from './components/HomeRail'
import { ScheduleCard } from './components/ScheduleCard'
import { getInitials, HOME_VIEW_TITLE, type HomeView } from './domain/home'
import { useHomeData } from './hooks/useHomeData'

type HomeItem =
  | { kind: 'project'; project: ProjectWithOwner }
  | { kind: 'composition'; composition: CompositionWithOwner }

const EMPTY_STATE: Record<HomeView, { title: string; hint: string; actionLabel: string }> = {
  projects: {
    title: 'Nenhum cronograma ainda',
    hint: 'Crie o primeiro cronograma para montar a linha do tempo.',
    actionLabel: 'Novo cronograma',
  },
  compositions: {
    title: 'Nenhuma composição ainda',
    hint: 'Combine dois ou mais cronogramas em uma única linha do tempo.',
    actionLabel: 'Nova composição',
  },
  shared: {
    title: 'Nada compartilhado com você',
    hint: 'Quando outro usuário autorizar a edição, o item aparece aqui.',
    actionLabel: 'Ver meus cronogramas',
  },
}

/**
 * Tela inicial no padrão browserMate.
 *
 * Uma grade de cards, três vistas no rail e nenhuma frase: o papel do usuário
 * aparece como selo no card, no lugar das seções "Meus / Compartilhados /
 * Demais" que repetiam título, descrição e estado vazio.
 */
export function HomePage() {
  const { user, profile, signOut } = useAuth()
  const navigate = useNavigate()
  const userId = user?.id ?? ''
  const {
    projects,
    compositions,
    projectRoles,
    compositionRoles,
    tasksByProject,
    isLoading,
    loadError,
    reload,
  } = useHomeData(userId)

  const [view, setView] = useState<HomeView>('projects')
  const [actionError, setActionError] = useState<string | null>(null)
  const [createOpen, setCreateOpen] = useState(false)
  const [compositionCreateOpen, setCompositionCreateOpen] = useState(false)
  const [shareProject, setShareProject] = useState<ProjectWithOwner | null>(null)
  const [shareComposition, setShareComposition] = useState<CompositionWithOwner | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<ProjectWithOwner | null>(null)
  const [deleteCompositionTarget, setDeleteCompositionTarget] = useState<CompositionWithOwner | null>(null)
  const [isDeleting, setIsDeleting] = useState(false)
  const [duplicatingId, setDuplicatingId] = useState<string | null>(null)

  const displayName = profile?.display_name?.trim() || user?.email || 'Usuário'

  const items = useMemo<HomeItem[]>(() => {
    const projectItems = projects.map((project) => ({ kind: 'project' as const, project }))
    const compositionItems = compositions.map((composition) => ({
      kind: 'composition' as const,
      composition,
    }))

    if (view === 'projects') return projectItems
    if (view === 'compositions') return compositionItems
    // "Compartilhados comigo" e o que outro usuario autorizou a editar:
    // os itens so visiveis (papel de visualizacao) nao entram.
    return [
      ...projectItems.filter((item) => projectRoles.get(item.project.id) === 'editor'),
      ...compositionItems.filter((item) => compositionRoles.get(item.composition.id) === 'editor'),
    ]
  }, [view, projects, compositions, projectRoles, compositionRoles])

  const emptyState = EMPTY_STATE[view]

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
    setIsDeleting(true)
    try {
      await deleteProject(deleteTarget.id)
      setDeleteTarget(null)
      await reload().catch(() => undefined)
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Não foi possível excluir o cronograma.')
    } finally {
      setIsDeleting(false)
    }
  }

  async function handleConfirmDeleteComposition() {
    if (!deleteCompositionTarget) return
    setIsDeleting(true)
    try {
      await deleteComposition(deleteCompositionTarget.id)
      setDeleteCompositionTarget(null)
      await reload().catch(() => undefined)
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Não foi possível excluir a composição.')
    } finally {
      setIsDeleting(false)
    }
  }

  async function handleSignOut() {
    await signOut()
    navigate('/login', { replace: true })
  }

  function handleEmptyAction() {
    if (view === 'compositions') {
      setCompositionCreateOpen(true)
      return
    }
    if (view === 'shared') {
      setView('projects')
      return
    }
    setCreateOpen(true)
  }

  return (
    <div className="bm-app">
      <HomeNavbar
        displayName={displayName}
        email={user?.email ?? ''}
        initials={getInitials(displayName)}
        onSignOut={() => void handleSignOut()}
      />

      <div className="bm-body">
        <HomeRail
          view={view}
          onViewChange={setView}
          onCreateProject={() => setCreateOpen(true)}
          onCreateComposition={() => setCompositionCreateOpen(true)}
        />

        <main className="bm-main">
          <HomeHeader title={HOME_VIEW_TITLE[view]} />

          {loadError ? (
            <Alert variant="destructive" className="mt-4">
              <CircleAlert aria-hidden="true" />
              <AlertTitle>Erro ao carregar</AlertTitle>
              <AlertDescription>{loadError}</AlertDescription>
            </Alert>
          ) : null}

          {actionError ? (
            <Alert variant="destructive" className="mt-4">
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
          ) : items.length === 0 ? (
            <div className="bm-grid">
              <HomeEmpty
                icon={<FolderPlus />}
                title={emptyState.title}
                hint={emptyState.hint}
                actionLabel={emptyState.actionLabel}
                actionIcon={view === 'shared' ? <ChartGantt /> : undefined}
                onAction={handleEmptyAction}
              />
            </div>
          ) : (
            <div className="bm-grid">
              {items.map((item) =>
                item.kind === 'project' ? (
                  <ScheduleCard
                    key={item.project.id}
                    project={item.project}
                    role={projectRoles.get(item.project.id) ?? 'viewer'}
                    tasks={tasksByProject.get(item.project.id) ?? []}
                    isDuplicating={duplicatingId === item.project.id}
                    onShare={() => setShareProject(item.project)}
                    onDuplicate={() => void handleDuplicate(item.project)}
                    onDelete={() => setDeleteTarget(item.project)}
                  />
                ) : (
                  <CompositionCard
                    key={item.composition.id}
                    composition={item.composition}
                    role={compositionRoles.get(item.composition.id) ?? 'viewer'}
                    tasksByProject={tasksByProject}
                    onShare={() => setShareComposition(item.composition)}
                    onDelete={() => setDeleteCompositionTarget(item.composition)}
                  />
                ),
              )}
            </div>
          )}
        </main>
      </div>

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

      {compositionCreateOpen ? (
        <CompositionCreateDialog
          projects={projects}
          onSubmit={async (values) => {
            try {
              const createdId = await createComposition(values)
              navigate('/compositions/' + createdId)
              return null
            } catch (err) {
              return err instanceof Error ? err.message : translateCompositionError(err)
            }
          }}
          onClose={() => setCompositionCreateOpen(false)}
        />
      ) : null}

      {shareProject ? (
        <ShareDialog
          project={shareProject}
          onClose={() => setShareProject(null)}
          onChanged={() => void reload().catch(() => undefined)}
        />
      ) : null}

      {shareComposition ? (
        <CompositionShareDialog
          composition={{
            id: shareComposition.id,
            name: shareComposition.name,
            owner: shareComposition.owner,
          }}
          onChanged={() => void reload().catch(() => undefined)}
          onClose={() => setShareComposition(null)}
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

      {deleteCompositionTarget ? (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open && !isDeleting) setDeleteCompositionTarget(null)
          }}
        >
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Excluir composição?</DialogTitle>
              <DialogDescription>
                A composição <span className="font-medium text-foreground">{deleteCompositionTarget.name}</span> e suas
                configurações de apresentação serão excluídas permanentemente. Os cronogramas de origem não são alterados.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setDeleteCompositionTarget(null)}
                disabled={isDeleting}
              >
                Cancelar
              </Button>
              <Button
                type="button"
                variant="destructive"
                onClick={() => void handleConfirmDeleteComposition()}
                disabled={isDeleting}
              >
                {isDeleting ? (
                  <>
                    <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                    Excluindo...
                  </>
                ) : (
                  <>
                    <Trash2 aria-hidden="true" />
                    Excluir composição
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
