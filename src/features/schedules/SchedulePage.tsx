import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  ArrowLeft,
  Check,
  CircleAlert,
  Clock,
  FileText,
  Info,
  ListPlus,
  LoaderCircle,
  Palette,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Plus,
  RefreshCw,
  Share2,
  Trash2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useAuth } from '@/features/auth/auth-context'
import { FullScreenLoader } from '@/components/layout/FullScreenLoader'
import { GanttAdapter, type IndentTaskPayload, type MoveTaskPayload } from '@/features/gantt/svar/GanttAdapter'
import { useChartFullscreen } from '@/features/gantt/useChartFullscreen'
import { cn } from '@/lib/utils'
import { applySvarTaskPatch } from '@/features/gantt/svar/mapping'
import { hasDependency, wouldCreateDependencyCycle } from '@/domain/dependencies'
import {
  applyIndentTask,
  applyMoveTask,
  applyReparentTask,
  computeEffectiveRanges,
  hasChildren as taskHasChildren,
  nextPosition,
  planTaskDeletion,
  type TaskDeletionMode,
} from '@/domain/tasks'
import { countTasksByGroup } from '@/domain/groups'
import { formatDateTimeBR, todayISO } from '@/lib/dates'
import { listDependencies } from '@/services/dependencies'
import { createGroup, deleteGroup, listGroups, updateGroup } from '@/services/groups'
import { getProject, fetchProjectRole, updateProject } from '@/services/projects'
import { listTasks } from '@/services/tasks'
import type { DependencyRow, GroupRow, ProjectRole, ProjectWithOwner, TaskRow } from '@/types/domain'
import { DeleteTasksDialog } from './components/DeleteTasksDialog'
import { GroupsDialog } from './components/GroupsDialog'
import { ProjectFormDialog } from './components/ProjectFormDialog'
import { ShareDialog } from './components/ShareDialog'
import { TaskDialog, type TaskDraft } from './components/TaskDialog'
import { useScheduleAutosave, type SaveStatus } from './useAutosave'

type TaskDialogState =
  | { mode: 'create'; parentId: string | null }
  | { mode: 'edit'; taskId: string }
  | { mode: 'view'; taskId: string }

const ROLE_LABEL: Record<ProjectRole, string> = {
  owner: 'Proprietário',
  editor: 'Editor autorizado',
  viewer: 'Somente leitura',
}

function SaveIndicator({ status }: { status: SaveStatus }) {
  if (status === 'saving') {
    return (
      <span className="inline-flex items-center gap-1 text-muted-foreground" role="status">
        <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
        Salvando...
      </span>
    )
  }
  if (status === 'pending') {
    return (
      <span className="inline-flex items-center gap-1 text-amber-600" role="status">
        <Clock className="size-3.5" aria-hidden="true" />
        Alterações pendentes
      </span>
    )
  }
  if (status === 'error') {
    return (
      <span className="inline-flex items-center gap-1 text-destructive" role="status">
        <CircleAlert className="size-3.5" aria-hidden="true" />
        Erro ao salvar
      </span>
    )
  }
  return (
    <span className="inline-flex items-center gap-1 text-emerald-600" role="status">
      <Check className="size-3.5" aria-hidden="true" />
      Alterações salvas
    </span>
  )
}

export function SchedulePage() {
  const { projectId = '' } = useParams<{ projectId: string }>()
  const { user } = useAuth()
  const userId = user?.id ?? ''

  const [project, setProject] = useState<ProjectWithOwner | null>(null)
  const [role, setRole] = useState<ProjectRole | null>(null)
  const [tasks, setTasks] = useState<TaskRow[]>([])
  const [dependencies, setDependencies] = useState<DependencyRow[]>([])
  const [groups, setGroups] = useState<GroupRow[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [notFound, setNotFound] = useState(false)

  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(new Set())
  const [ganttKey, setGanttKey] = useState(0)

  const [actionError, setActionError] = useState<string | null>(null)
  const [taskDialog, setTaskDialog] = useState<TaskDialogState | null>(null)
  const [projectDialogOpen, setProjectDialogOpen] = useState(false)
  const [descriptionOpen, setDescriptionOpen] = useState(false)
  const [shareOpen, setShareOpen] = useState(false)
  const [deleteConfirm, setDeleteConfirm] = useState<string[] | null>(null)
  // Painel de grupos: define a cor de cada grupo do cronograma.
  const [groupsOpen, setGroupsOpen] = useState(false)
  const [groupBusy, setGroupBusy] = useState(false)
  const [groupError, setGroupError] = useState<string | null>(null)
  // Como tratar as subtarefas aninhadas na exclusão.
  const [deleteMode, setDeleteMode] = useState<TaskDeletionMode>('promote')
  // Tabela de atividades recolhida como gaveta: o gráfico ocupa toda a largura do viewport.
  const [gridVisible, setGridVisible] = useState(true)
  // Tela cheia do gráfico: equivale ao F11 e deixa visível apenas o conteúdo da grade.
  const { isFullscreen, containerRef, enter: enterFullscreen, exit: exitFullscreen } = useChartFullscreen()

  const tasksRef = useRef<TaskRow[]>([])
  const depsRef = useRef<DependencyRow[]>([])
  const autosave = useScheduleAutosave()

  // Carrega cronograma, permissão, tarefas e dependências.
  useEffect(() => {
    if (!projectId || !userId) return
    let cancelled = false

    const load = async () => {
      try {
        const loadedProject = await getProject(projectId)
        if (cancelled) return
        if (!loadedProject) {
          setNotFound(true)
          setIsLoading(false)
          return
        }
        const [loadedRole, loadedTasks, loadedDependencies, loadedGroups] = await Promise.all([
          fetchProjectRole(projectId, userId, loadedProject.owner_id),
          listTasks(projectId),
          listDependencies(projectId),
          listGroups(projectId),
        ])
        if (cancelled) return
        tasksRef.current = loadedTasks
        depsRef.current = loadedDependencies
        setProject(loadedProject)
        setRole(loadedRole)
        setTasks(loadedTasks)
        setDependencies(loadedDependencies)
        setGroups(loadedGroups)
        setIsLoading(false)
      } catch (err) {
        if (cancelled) return
        setLoadError(err instanceof Error ? err.message : 'Não foi possível carregar o cronograma.')
        setIsLoading(false)
      }
    }

    void load()
    return () => {
      cancelled = true
    }
  }, [projectId, userId])

  const canEdit = role === 'owner' || role === 'editor'

  // A API do Gantt não é mais usada para zoom: os botões de lupa controlam a tela cheia.
  const handleApiReady = useCallback(() => {}, [])

  // Período efetivo exibido na grade: união do prazo próprio com o dos filhos.
  const effectiveRanges = useMemo(() => computeEffectiveRanges(tasks), [tasks])
  // Quantidade de atividades por grupo, exibida no painel de grupos.
  const groupTaskCounts = useMemo(() => countTasksByGroup(tasks), [tasks])

  const selectedTaskIds = useMemo(() => {
    const existing = new Set(tasks.map((task) => task.id))
    return selectedIds.filter((id) => existing.has(id))
  }, [selectedIds, tasks])

  const singleSelectedId = selectedTaskIds.length === 1 ? selectedTaskIds[0] : null
  const singleSelectedTask = singleSelectedId ? tasks.find((task) => task.id === singleSelectedId) ?? null : null

  const replaceTasks = useCallback((next: TaskRow[]) => {
    tasksRef.current = next
    setTasks(next)
  }, [])

  const replaceDependencies = useCallback((next: DependencyRow[]) => {
    depsRef.current = next
    setDependencies(next)
  }, [])

  // ----- Callbacks do adaptador SVAR -----
  const handleSelectionChange = useCallback((ids: string[]) => {
    setSelectedIds(ids)
  }, [])

  const handleOpenChange = useCallback((id: string, open: boolean) => {
    setCollapsedIds((prev) => {
      const next = new Set(prev)
      if (open) next.delete(id)
      else next.add(id)
      return next
    })
  }, [])

  const handleInvalidAction = useCallback((message: string) => {
    setActionError(message)
  }, [])

  const validateNewLink = useCallback((source: string, target: string): string | null => {
    if (source === target) {
      return 'Não é possível criar uma dependência de uma atividade com ela mesma.'
    }
    const deps = depsRef.current
    if (hasDependency(deps, source, target)) {
      return 'Essa dependência já existe.'
    }
    if (wouldCreateDependencyCycle(deps, source, target)) {
      return 'Dependência não permitida: criaria um ciclo entre as atividades.'
    }
    return null
  }, [])

  const handleTaskInlineUpdate = useCallback(
    (taskId: string, patch: Record<string, unknown>) => {
      const current = tasksRef.current
      const existing = current.find((task) => task.id === taskId)
      if (!existing) return
      const children = current.some((task) => task.parent_id === taskId)
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const updated = applySvarTaskPatch(existing, patch as any, children)
      if (!updated) return
      replaceTasks(current.map((task) => (task.id === taskId ? updated : task)))
      autosave.markTaskUpsert(updated)
    },
    [autosave, replaceTasks],
  )

  const handleLinkAdd = useCallback(
    (source: string, target: string) => {
      if (!projectId) return
      const current = depsRef.current
      const validation = validateNewLink(source, target)
      if (validation) {
        setActionError(validation)
        return
      }
      const dep: DependencyRow = {
        id: crypto.randomUUID(),
        project_id: projectId,
        predecessor_id: source,
        successor_id: target,
        type: 'FS',
        lag: 0,
        created_at: new Date().toISOString(),
      }
      replaceDependencies([...current, dep])
      autosave.markDependencyUpsert(dep)
    },
    [autosave, projectId, replaceDependencies, validateNewLink],
  )

  const handleLinkDelete = useCallback(
    (linkId: string) => {
      const current = depsRef.current
      if (!current.some((dep) => dep.id === linkId)) return
      replaceDependencies(current.filter((dep) => dep.id !== linkId))
      autosave.markDependencyDelete(linkId)
    },
    [autosave, replaceDependencies],
  )

  const rejectAndResync = useCallback((message: string) => {
    setActionError(message)
    // Força a remontagem do Gantt para voltar ao estado persistido no domínio.
    setGanttKey((value) => value + 1)
  }, [])

  const handleMoveTask = useCallback(
    (payload: MoveTaskPayload) => {
      const current = tasksRef.current
      const moving = current.find((task) => task.id === payload.id)
      if (!moving) return
      if (payload.mode === 'child' && payload.target) {
        const target = current.find((task) => task.id === payload.target)
        if (target && target.is_milestone) {
          rejectAndResync('Marcos não podem receber subtarefas.')
          return
        }
      }
      const result = applyMoveTask(current, payload)
      if (!result.ok) {
        rejectAndResync(result.message)
        return
      }
      if (result.changed.length === 0) return
      replaceTasks(result.tasks)
      autosave.markTasksUpsert(result.changed)
    },
    [autosave, rejectAndResync, replaceTasks],
  )

  const handleIndentTask = useCallback(
    (payload: IndentTaskPayload) => {
      const result = applyIndentTask(tasksRef.current, payload)
      if (!result.ok) {
        rejectAndResync(result.message)
        return
      }
      if (result.changed.length === 0) return
      replaceTasks(result.tasks)
      autosave.markTasksUpsert(result.changed)
    },
    [autosave, rejectAndResync, replaceTasks],
  )

  // ----- Toolbar -----
  function openCreateTask(parentId: string | null) {
    setActionError(null)
    if (parentId) {
      const parent = tasksRef.current.find((task) => task.id === parentId)
      if (!parent) return
      if (parent.is_milestone) {
        setActionError('Marcos não podem receber subtarefas.')
        return
      }
    }
    setTaskDialog({ mode: 'create', parentId })
  }

  function handleTaskSubmit(draft: TaskDraft) {
    if (!taskDialog || !projectId) return
    const current = tasksRef.current

    if (taskDialog.mode === 'create') {
      // O pai pode ser trocado no diálogo antes de criar a atividade.
      const newParentId = draft.parent_id ?? null
      if (newParentId) {
        const parent = current.find((task) => task.id === newParentId)
        if (!parent) return
        if (parent.is_milestone) {
          setActionError('Marcos não podem receber subtarefas.')
          return
        }
      }
      const newTask: TaskRow = {
        id: crypto.randomUUID(),
        project_id: projectId,
        parent_id: newParentId,
        name: draft.name,
        description: draft.description,
        start_date: draft.start_date,
        end_date: draft.is_milestone ? draft.start_date : draft.end_date,
        progress: draft.is_milestone ? 0 : draft.progress,
        color: null,
        position: nextPosition(current, newParentId),
        is_milestone: draft.is_milestone,
        group_id: draft.group_id,
        // Espelho do grupo: o banco preenche com o nome do grupo vinculado.
        group_name: groups.find((group) => group.id === draft.group_id)?.name ?? null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }
      replaceTasks([...current, newTask])
      autosave.markTaskUpsert(newTask)
      if (newParentId) {
        setCollapsedIds((prev) => {
          if (!prev.has(newParentId)) return prev
          const next = new Set(prev)
          next.delete(newParentId)
          return next
        })
      }
      setTaskDialog(null)
      return
    }

    if (taskDialog.mode === 'edit') {
      const existing = current.find((task) => task.id === taskDialog.taskId)
      if (!existing) return
      const hasKids = taskHasChildren(current, existing.id)

      // Mudança de grupo: a atividade (e sua descendência) vai para outro pai.
      let base = current
      let reparented: TaskRow[] = []
      if ((draft.parent_id ?? null) !== (existing.parent_id ?? null)) {
        const result = applyReparentTask(current, { id: existing.id, parentId: draft.parent_id ?? null })
        if (!result.ok) {
          setActionError(result.message)
          return
        }
        base = result.tasks
        reparented = result.changed
      }

      const moved = base.find((task) => task.id === existing.id) ?? existing
      const merged: TaskRow = {
        ...moved,
        name: draft.name,
        description: draft.description,
        progress: hasKids ? draft.progress : draft.is_milestone ? 0 : draft.progress,
        color: null,
        is_milestone: hasKids ? false : draft.is_milestone,
        start_date: hasKids ? existing.start_date : draft.start_date,
        end_date: hasKids ? existing.end_date : draft.is_milestone ? draft.start_date : draft.end_date,
        group_id: draft.group_id,
        // Espelho do grupo: enviado junto do id para que a desvinculação seja respeitada.
        group_name: groups.find((group) => group.id === draft.group_id)?.name ?? null,
      }
      replaceTasks(base.map((task) => (task.id === existing.id ? merged : task)))
      const upserts = new Map<string, TaskRow>()
      for (const task of reparented) upserts.set(task.id, task)
      upserts.set(merged.id, merged)
      autosave.markTasksUpsert([...upserts.values()])
      setTaskDialog(null)
    }
  }

  function confirmDeleteTasks() {
    if (!deleteConfirm) return
    const currentTasks = tasksRef.current
    const currentDeps = depsRef.current
    // O plano define se as subtarefas somem junto com o pai ou sobem de nível.
    const plan = planTaskDeletion(currentTasks, deleteConfirm, deleteMode)
    const removedIds = new Set(plan.removedIds)
    const nextDeps = currentDeps.filter(
      (dep) => !removedIds.has(dep.predecessor_id) && !removedIds.has(dep.successor_id),
    )
    replaceTasks(plan.tasks)
    replaceDependencies(nextDeps)
    autosave.markTaskDelete(plan.removedIds)
    // Atividades que mudaram de nível precisam ser gravadas.
    if (plan.changed.length > 0) autosave.markTasksUpsert(plan.changed)
    setDeleteConfirm(null)
    setSelectedIds([])
    setTaskDialog(null)
  }

  // ----- Grupos -----
  // Recarrega grupos e atividades: excluir um grupo deixa as atividades sem grupo.
  const refreshGroups = useCallback(async () => {
    if (!projectId) return
    const [freshGroups, freshTasks] = await Promise.all([listGroups(projectId), listTasks(projectId)])
    setGroups(freshGroups)
    replaceTasks(freshTasks)
  }, [projectId, replaceTasks])

  const runGroupAction = useCallback(
    async (action: () => Promise<void>) => {
      setGroupBusy(true)
      setGroupError(null)
      try {
        await action()
        await refreshGroups()
      } catch (err) {
        setGroupError(err instanceof Error ? err.message : 'Não foi possível salvar o grupo.')
      } finally {
        setGroupBusy(false)
      }
    },
    [refreshGroups],
  )

  function handleGroupCreate(name: string, color: string) {
    if (!projectId) return
    void runGroupAction(async () => {
      await createGroup(projectId, { name, color, position: groups.length })
    })
  }

  function handleGroupRename(groupId: string, name: string) {
    void runGroupAction(async () => {
      await updateGroup(groupId, { name })
    })
  }

  function handleGroupRecolor(groupId: string, color: string) {
    void runGroupAction(async () => {
      await updateGroup(groupId, { color })
    })
  }

  function handleGroupDelete(groupId: string) {
    void runGroupAction(async () => {
      await deleteGroup(groupId)
    })
  }

  // ----- Render -----
  if (isLoading) {
    return <FullScreenLoader label="Carregando cronograma..." />
  }

  if (notFound) {
    return (
      <div className="mx-auto max-w-lg space-y-4 py-12 text-center">
        <h1 className="font-heading text-xl font-semibold">Cronograma não encontrado</h1>
        <p className="text-sm text-muted-foreground">O cronograma pode ter sido excluído ou o endereço está incorreto.</p>
        <Button render={<Link to="/" />} variant="outline">
          <ArrowLeft aria-hidden="true" />
          Voltar para o dashboard
        </Button>
      </div>
    )
  }

  if (loadError || !project || !role) {
    return (
      <div className="mx-auto max-w-lg space-y-4 py-12 text-center">
        <h1 className="font-heading text-xl font-semibold">Não foi possível abrir o cronograma</h1>
        <p className="text-sm text-muted-foreground">{loadError ?? 'Erro inesperado ao carregar os dados.'}</p>
        <Button render={<Link to="/" />} variant="outline">
          <ArrowLeft aria-hidden="true" />
          Voltar para o dashboard
        </Button>
      </div>
    )
  }

  let taskDialogNode: ReactNode = null
  if (taskDialog) {
    if (taskDialog.mode === 'create') {
      const parent = taskDialog.parentId ? tasks.find((task) => task.id === taskDialog.parentId) ?? null : null
      const baseDate = parent?.start_date ?? todayISO()
      taskDialogNode = (
        <TaskDialog
          mode="create"
          parentName={parent?.name ?? null}
          tasks={tasks}
          groups={groups}
          initial={{
            name: '',
            description: '',
            start_date: baseDate,
            end_date: baseDate,
            progress: 0,
            is_milestone: false,
            parent_id: taskDialog.parentId,
            group_id: null,
          }}
          onSubmit={handleTaskSubmit}
          onClose={() => setTaskDialog(null)}
        />
      )
    } else {
      const task = tasks.find((item) => item.id === taskDialog.taskId)
      if (task) {
        const hasKids = taskHasChildren(tasks, task.id)
        const range = effectiveRanges.get(task.id)
        const start = (hasKids ? range?.start : task.start_date) ?? todayISO()
        const end = (hasKids ? range?.end : task.end_date) ?? start
        taskDialogNode = (
          <TaskDialog
            mode={taskDialog.mode}
            taskHasChildren={hasKids}
            tasks={tasks}
            taskId={task.id}
            groups={groups}
            initial={{
              name: task.name,
              description: task.description,
              start_date: start,
              end_date: end,
              progress: task.progress,
              is_milestone: task.is_milestone,
              parent_id: task.parent_id ?? null,
              group_id: task.group_id ?? null,
            }}
            onSubmit={taskDialog.mode === 'edit' ? handleTaskSubmit : undefined}
            onClose={() => setTaskDialog(null)}
          />
        )
      }
    }
  }

  const lastUpdatedAt = tasks.reduce(
    (latest, task) => (task.updated_at > latest ? task.updated_at : latest),
    project.updated_at,
  )

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 px-4 pb-4 pt-4 sm:px-6">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="size-3.5" aria-hidden="true" />
            Cronogramas
          </Link>
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <h1 className="font-heading text-xl font-semibold tracking-tight break-words sm:text-2xl">{project.name}</h1>
            <Badge variant={role === 'owner' ? 'default' : role === 'editor' ? 'secondary' : 'outline'}>{ROLE_LABEL[role]}</Badge>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
            <span>Proprietário: {project.owner?.display_name ?? '—'}</span>
            <span aria-hidden="true">·</span>
            <span>Atualizado em {formatDateTimeBR(lastUpdatedAt)}</span>
            <span aria-hidden="true">·</span>
            <SaveIndicator status={autosave.status} />
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => setGroupsOpen(true)}>
              <Palette aria-hidden="true" />
              Grupos
            </Button>
            <Button variant="outline" size="sm" onClick={() => setDescriptionOpen(true)}>
              <FileText aria-hidden="true" />
              Descrição
            </Button>
            {canEdit ? (
              <Button variant="outline" size="sm" onClick={() => setProjectDialogOpen(true)}>
                <Pencil aria-hidden="true" />
                Editar dados
              </Button>
            ) : null}
            {role === 'owner' ? (
              <Button variant="outline" size="sm" onClick={() => setShareOpen(true)}>
                <Share2 aria-hidden="true" />
                Compartilhar
              </Button>
            ) : null}
          </div>
        </div>
      </div>

      {!canEdit ? (
        <Alert className="shrink-0">
          <Info aria-hidden="true" />
          <AlertTitle>Modo somente leitura</AlertTitle>
          <AlertDescription>
            Você pode navegar, alterar a escala, expandir atividades e consultar detalhes. A edição é restrita ao
            proprietário e aos editores autorizados.
          </AlertDescription>
        </Alert>
      ) : null}

      {actionError ? (
        <Alert variant="destructive" className="shrink-0">
          <CircleAlert aria-hidden="true" />
          <AlertTitle>Ação não permitida</AlertTitle>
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

      {autosave.status === 'error' ? (
        <Alert variant="destructive" className="shrink-0">
          <CircleAlert aria-hidden="true" />
          <AlertTitle>Não foi possível salvar</AlertTitle>
          <AlertDescription className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <span>{autosave.error ?? 'Erro ao salvar as alterações.'}</span>
            <Button type="button" variant="outline" size="sm" onClick={autosave.retry}>
              <RefreshCw aria-hidden="true" />
              Tentar novamente
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}

      <div
        ref={containerRef}
        className={cn(
          'flex min-h-0 flex-1 flex-col',
          isFullscreen && 'fixed inset-0 z-50 h-dvh w-screen bg-background',
        )}
      >
        <Card className="min-h-0 flex-1 gap-0 overflow-hidden bg-background py-0">
        <div className="flex shrink-0 flex-col gap-2 border-b p-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            {canEdit ? (
              <>
                <Button size="sm" onClick={() => openCreateTask(null)}>
                  <Plus aria-hidden="true" />
                  Nova atividade
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!singleSelectedTask || singleSelectedTask.is_milestone}
                  title={
                    !singleSelectedTask
                      ? 'Selecione uma atividade'
                      : singleSelectedTask.is_milestone
                        ? 'Marcos não podem receber subtarefas'
                        : 'Adicionar subtarefa à atividade selecionada'
                  }
                  onClick={() => singleSelectedTask && openCreateTask(singleSelectedTask.id)}
                >
                  <ListPlus aria-hidden="true" />
                  Subtarefa
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!singleSelectedTask}
                  onClick={() => singleSelectedTask && setTaskDialog({ mode: 'edit', taskId: singleSelectedTask.id })}
                >
                  <Pencil aria-hidden="true" />
                  Editar
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={selectedTaskIds.length === 0}
                  className="text-destructive hover:text-destructive"
                  onClick={() => {
                    setDeleteMode('promote')
                    setDeleteConfirm(selectedTaskIds)
                  }}
                >
                  <Trash2 aria-hidden="true" />
                  Excluir
                </Button>
              </>
            ) : (
              <Button
                size="sm"
                variant="outline"
                disabled={!singleSelectedTask}
                onClick={() => singleSelectedTask && setTaskDialog({ mode: 'view', taskId: singleSelectedTask.id })}
              >
                <Info aria-hidden="true" />
                Detalhes
              </Button>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <Button
              size="icon-sm"
              variant="outline"
              title={gridVisible ? 'Recolher a tabela de atividades' : 'Exibir a tabela de atividades'}
              aria-label={gridVisible ? 'Recolher a tabela de atividades' : 'Exibir a tabela de atividades'}
              onClick={() => setGridVisible((value) => !value)}
            >
              {gridVisible ? <PanelLeftClose aria-hidden="true" /> : <PanelLeftOpen aria-hidden="true" />}
            </Button>
            <span className="mr-1 hidden text-xs text-muted-foreground sm:inline">
              {isFullscreen ? 'Sair da tela cheia' : 'Tela cheia'}
            </span>
            <Button
              size="icon-sm"
              variant="outline"
              title="Voltar ao normal (sair da tela cheia)"
              aria-label="Voltar ao normal"
              onClick={exitFullscreen}
            >
              <ZoomOut aria-hidden="true" />
            </Button>
            <Button
              size="icon-sm"
              variant="outline"
              title="Tela cheia do gráfico (como F11)"
              aria-label="Tela cheia do gráfico"
              onClick={enterFullscreen}
            >
              <ZoomIn aria-hidden="true" />
            </Button>
          </div>
        </div>

        <div className="relative min-h-0 w-full flex-1">
          <GanttAdapter
            key={project.id + '-' + ganttKey}
            tasks={tasks}
            dependencies={dependencies}
            groups={groups}
            readonly={!canEdit}
            collapsedIds={collapsedIds}
            selectedIds={selectedTaskIds}
            highlightToday
            showGrid={gridVisible}
            onApiReady={handleApiReady}
            onSelectionChange={handleSelectionChange}
            onOpenChange={handleOpenChange}
            onTaskInlineUpdate={handleTaskInlineUpdate}
            onLinkAdd={handleLinkAdd}
            onLinkDelete={handleLinkDelete}
            onMoveTask={handleMoveTask}
            onIndentTask={handleIndentTask}
            onInvalidAction={handleInvalidAction}
            validateNewLink={validateNewLink}
          />
          {tasks.length === 0 ? (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-background/70 p-6">
              <p className="max-w-sm text-center text-sm text-muted-foreground">
                {canEdit
                  ? 'Nenhuma atividade ainda. Use “Nova atividade” para começar ou crie um marco.'
                  : 'Este cronograma ainda não possui atividades.'}
              </p>
            </div>
          ) : null}
        </div>

        <p className="shrink-0 border-t px-3 py-1.5 text-[11px] leading-relaxed text-muted-foreground">
          Dicas: edite o nome diretamente na grade; arraste as barras para mudar datas e redimensione pelas extremidades.
          {canEdit
            ? ' Para criar uma dependência término-início, arraste a alça de uma atividade até outra atividade. Selecione um vínculo para excluí-lo. Expanda ou recolha subtarefas pela seta na grade.'
            : ' Expanda ou recolha subtarefas pela seta na grade e use os botões de lupa para alternar a tela cheia.'}
        </p>
        </Card>
      </div>

      {taskDialogNode}

      {projectDialogOpen ? (
        <ProjectFormDialog
          title="Editar dados do cronograma"
          description="Altere o nome e a descrição exibidos para todos os usuários."
          submitLabel="Salvar alterações"
          initial={{ name: project.name, description: project.description }}
          onSubmit={async (values) => {
            try {
              const updated = await updateProject(project.id, { name: values.name, description: values.description })
              setProject((prev) => (prev ? { ...prev, ...updated } : prev))
              return null
            } catch (err) {
              return err instanceof Error ? err.message : 'Não foi possível salvar os dados do cronograma.'
            }
          }}
          onClose={() => setProjectDialogOpen(false)}
        />
      ) : null}

      {groupsOpen ? (
        <GroupsDialog
          groups={groups}
          taskCounts={groupTaskCounts}
          canEdit={canEdit}
          busy={groupBusy}
          error={groupError}
          onCreate={handleGroupCreate}
          onRename={handleGroupRename}
          onRecolor={handleGroupRecolor}
          onDelete={handleGroupDelete}
          onClose={() => setGroupsOpen(false)}
        />
      ) : null}

      {shareOpen ? <ShareDialog project={project} onClose={() => setShareOpen(false)} /> : null}

      {descriptionOpen ? (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) setDescriptionOpen(false)
          }}
        >
          <DialogContent className="sm:max-w-lg">
            <DialogHeader>
              <DialogTitle>Descrição do cronograma</DialogTitle>
              <DialogDescription>
                {project.name} · proprietário {project.owner?.display_name ?? '—'}
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3">
              <p className="whitespace-pre-line text-sm leading-relaxed">
                {project.description?.trim() ? project.description : 'Este cronograma ainda não tem descrição.'}
              </p>
              <div className="grid gap-2 rounded-lg bg-muted/50 p-3 text-xs text-muted-foreground sm:grid-cols-2">
                <div>
                  <p className="font-medium text-foreground">Proprietário</p>
                  <p>{project.owner?.display_name ?? '—'}</p>
                </div>
                <div>
                  <p className="font-medium text-foreground">Atualizado em</p>
                  <p>{formatDateTimeBR(lastUpdatedAt)}</p>
                </div>
              </div>
            </div>
            <DialogFooter>
              {canEdit ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setDescriptionOpen(false)
                    setProjectDialogOpen(true)
                  }}
                >
                  <Pencil aria-hidden="true" />
                  Editar dados
                </Button>
              ) : null}
              <Button type="button" onClick={() => setDescriptionOpen(false)}>
                Fechar
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : null}

      {deleteConfirm ? (
        <DeleteTasksDialog
          open
          taskIds={deleteConfirm}
          tasks={tasks}
          mode={deleteMode}
          onModeChange={setDeleteMode}
          onConfirm={confirmDeleteTasks}
          onClose={() => setDeleteConfirm(null)}
        />
      ) : null}
    </div>
  )
}
