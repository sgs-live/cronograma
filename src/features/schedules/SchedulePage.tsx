import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  AlignVerticalJustifyCenter,
  ArrowLeft,
  Building2,
  Check,
  CircleAlert,
  Clock,
  FileText,
  Info,
  Link2,
  Layers,
  ListPlus,
  LoaderCircle,
  Maximize2,
  Minimize2,
  Pencil,
  Plus,
  RefreshCw,
  Share2,
  Trash2,
  User,
  X,
} from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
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
import { useHeaderSlots } from '@/components/layout/header-slots'
import { TimelineBoard } from '@/features/gantt/board/TimelineBoard'
import { GridControls } from '@/features/schedules/components/GridControls'
import { useChartFullscreen } from '@/features/gantt/useChartFullscreen'
import { cn } from '@/lib/utils'
import { TASK_PALETTE } from '@/domain/colors'
import {
  buildActivityNumbers,
  buildDependencyView,
  buildTimelineRows,
  buildVisibleRepresentatives,
  type TimelineLevel,
} from '@/domain/timeline'
import {
  applyAdjustEdgePeriod,
  applyMovePeriod,
  applyMoveTask,
  applyReparentTask,
  applyResizePeriod,
  computeEffectiveProgress,
  computeEffectiveRanges,
  hasChildren as taskHasChildren,
  nextPosition,
  planTaskDeletion,
  siblingPosition,
  type TaskDeletionMode,
} from '@/domain/tasks'
import { formatDateTimeBR, todayISO } from '@/lib/dates'
import {
  availableLabelOptions,
  collectLabelOptions,
  groupsToExpand,
  visibleTaskIds,
  type LabelFilter,
} from '@/domain/filters'
import { FilterSelect } from './components/FilterSelect'
import { listDependencies } from '@/services/dependencies'
import { getProject, fetchProjectRole, translateProjectError, updateProject } from '@/services/projects'
import { listTasks } from '@/services/tasks'
import type { DependencyRow, ProjectRole, ProjectWithOwner, TaskRow } from '@/types/domain'
import { DeleteTasksDialog } from './components/DeleteTasksDialog'
import { ProjectFormDialog } from './components/ProjectFormDialog'
import { ShareDialog } from './components/ShareDialog'
import { TaskDetailsModal } from './components/TaskDetailsModal'
import { TaskDialog, type TaskDraft } from './components/TaskDialog'
import { isPermissionError, useScheduleAutosave, type SaveStatus } from './useAutosave'

type TaskDialogState =
  | { mode: 'create'; parentId: string | null }
  | { mode: 'edit'; taskId: string }
  | { mode: 'view'; taskId: string }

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
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [notFound, setNotFound] = useState(false)

  const [selectedIds, setSelectedIds] = useState<string[]>([])
  /**
   * Atividades com as subtarefas fechadas. Enquanto o usuário não mexe, vale
   * o padrão (todas fechadas); a escolha dele vale só para o cronograma em
   * edição.
   */
  const [collapseChoice, setCollapseChoice] = useState<{ projectId: string; ids: Set<string> } | null>(null)
  // Linhas de dependência do quadro: desligadas, só a cadeia da atividade
  // selecionada ou todas as linhas em cor neutra.
  const [showDependencies, setShowDependencies] = useState(false)
  const [showAllDependencies, setShowAllDependencies] = useState(false)
  // Linhas de grade do canvas do grafico, separadas em tres grupos: as
  // horizontais (a linha de cada atividade), as verticais (os separadores
  // de mes) e as semanas (as divisorias dentro do mes). As semanas so
  // existem com as verticais ligadas.
  const [showRowLines, setShowRowLines] = useState(false)
  const [showColumnLines, setShowColumnLines] = useState(true)
  const [showWeekLines, setShowWeekLines] = useState(false)
  /**
   * As divisórias das semanas se ligam sozinhas ao entrar no mês ou na
   * semana — elas ajudam a ler as duas — e se desligam ao voltar para a
   * linha do tempo inteira, onde só as divisórias dos meses fazem sentido.
   * O botão continua valendo: dentro do mês ou da semana, quem quiser
   * desligá-las, desliga.
   */
  const handleLevelChange = useCallback((level: TimelineLevel) => {
    setShowWeekLines(level === 'month' || level === 'week')
  }, [])
  // A linha do dia atual e uma marca a parte: nao faz parte da grade e
  // por padrao fica escondida.
  const [showTodayLine, setShowTodayLine] = useState(false)
  // Filtros de setor e responsável: os nomes marcados definem as atividades
  // que o quadro mostra.
  const [sectorFilter, setSectorFilter] = useState<string[]>([])
  const [responsibleFilter, setResponsibleFilter] = useState<string[]>([])

  const [actionError, setActionError] = useState<string | null>(null)
  const [taskDialog, setTaskDialog] = useState<TaskDialogState | null>(null)
  // Modal de detalhes (anotações da atividade), aberto ao clicar no chip.
  const [details, setDetails] = useState<{ task: TaskRow } | null>(null)
  const [projectDialogOpen, setProjectDialogOpen] = useState(false)
  const [descriptionOpen, setDescriptionOpen] = useState(false)
  const [shareOpen, setShareOpen] = useState(false)
  /**
   * O proprietario revogou a autorizacao durante a sessao: o cronograma volta
   * ao modo somente leitura e o que ficou pendente (nunca gravado) some.
   */
  const [permissionLost, setPermissionLost] = useState(false)
  const [deleteConfirm, setDeleteConfirm] = useState<string[] | null>(null)
  // Como tratar as subtarefas aninhadas na exclusão.
  const [deleteMode, setDeleteMode] = useState<TaskDeletionMode>('promote')
  // Tela cheia do gráfico: equivale ao F11 e deixa visível apenas o conteúdo da grade.
  const { isFullscreen, containerRef, enter: enterFullscreen, exit: exitFullscreen } = useChartFullscreen()

  const tasksRef = useRef<TaskRow[]>([])
  const depsRef = useRef<DependencyRow[]>([])
  const autosave = useScheduleAutosave()
  // Descartar o que ficou pendente e avisar da perda de permissao: as duas
  // funcoes sao estaveis, para nao refazerem o efeito a cada render.
  const { discard: discardPending, onPermissionDenied: registerPermissionDenied } = autosave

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
        const [loadedRole, loadedTasks, loadedDependencies] = await Promise.all([
          fetchProjectRole(projectId, userId, loadedProject.owner_id),
          listTasks(projectId),
          listDependencies(projectId),
        ])
        if (cancelled) return
        tasksRef.current = loadedTasks
        depsRef.current = loadedDependencies
        setProject(loadedProject)
        setRole(loadedRole)
        setTasks(loadedTasks)
        setDependencies(loadedDependencies)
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

  // Última atualização do cronograma: a mais recente entre as tarefas.
  const lastUpdatedAt = useMemo(
    () =>
      tasks.reduce(
        (latest, task) => (task.updated_at > latest ? task.updated_at : latest),
        project?.updated_at ?? '',
      ),
    [tasks, project?.updated_at],
  )

  /**
   * O cabeçalho do cronograma sobe para o cabeçalho do aplicativo: a seta de
   * voltar fica antes do ícone, o nome do cronograma ao lado do nome do
   * aplicativo, e os dados e as ações perto do usuário logado.
   */
  const { setSlots } = useHeaderSlots()
  useEffect(() => {
    if (!project) {
      setSlots({})
      return
    }
    setSlots({
      beforeBrand: (
        <Link
          to="/"
          className="inline-flex items-center rounded-md p-1 text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
          aria-label="Voltar para os cronogramas"
          title="Voltar para os cronogramas"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
        </Link>
      ),
      // O nome do cronograma é o título da linha: a marca do aplicativo
      // ("Gantty") fica só nas demais telas.
      replaceBrand: (
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
          <h1
            className="truncate font-heading text-xl font-bold tracking-tight text-foreground"
            title={project.name}
          >
            {project.name}
          </h1>
          <span className="flex items-center gap-2 text-xs text-muted-foreground">
            <SaveIndicator status={autosave.status} />
            <span aria-hidden="true">·</span>
            <span className="hidden sm:inline">Atualizado em {formatDateTimeBR(lastUpdatedAt)}</span>
          </span>
        </div>
      ),
      beforeUser: (
        <div className="flex flex-wrap items-center gap-2">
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
            <Button size="sm" onClick={() => setShareOpen(true)}>
              <Share2 aria-hidden="true" />
              Compartilhar
            </Button>
          ) : null}
        </div>
      ),
      // O papel fica sob o nome do usuário, no canto direito da linha.
      underUserName: role === 'owner' ? 'Proprietário' : null,
    })
    return () => setSlots({})
  }, [autosave.status, canEdit, lastUpdatedAt, project, role, setSlots])

  // Período efetivo exibido na grade: união do prazo próprio com o dos filhos.
  const effectiveRanges = useMemo(() => computeEffectiveRanges(tasks), [tasks])
  // Progresso efetivo: a tarefa com subtarefas resume o delas.
  const effectiveProgress = useMemo(() => computeEffectiveProgress(tasks), [tasks])
  // Atividades que têm subtarefas (para fechar e abrir todas de uma vez).
  const parentTaskIds = useMemo(() => {
    const ids = new Set<string>()
    for (const task of tasks) {
      if (task.parent_id) ids.add(task.parent_id)
    }
    return ids
  }, [tasks])

  // Escolhas dos dois filtros. O setor pertence a atividade (a tarefa de
  // raiz) e o responsavel a cada subtarefa; marcados os dois, a atividade
  // precisa atender aos dois.
  const labelFilter = useMemo<LabelFilter>(
    () => ({ sectors: sectorFilter, responsibles: responsibleFilter }),
    [responsibleFilter, sectorFilter],
  )
  // Nomes já cadastrados no cronograma (autocompletar do editor).
  const labelOptions = useMemo(() => collectLabelOptions(tasks), [tasks])
  // As opções de um filtro são recortadas pela escolha do outro: com um setor
  // marcado, só ficam os responsáveis que trabalham com ele.
  const filterOptions = useMemo(() => availableLabelOptions(tasks, labelFilter), [labelFilter, tasks])
  // Ids das atividades que o filtro deixa passar (null = todas).
  const filteredTaskIds = useMemo(() => visibleTaskIds(tasks, labelFilter), [labelFilter, tasks])

  /**
   * Padrão do quadro: ao entrar, todas as subtarefas vêm fechadas; o usuário
   * abre as que quiser (pela seta da linha ou pelos botões do cabeçalho).
   *
   * O filtro de responsável abre os grupos que têm uma subtarefa marcada:
   * do contrário, a atividade que respondeu ao filtro ficaria escondida
   * dentro do resumo fechado.
   */
  const collapsedIds = useMemo(() => {
    const base =
      collapseChoice && collapseChoice.projectId === projectId
        ? collapseChoice.ids
        : new Set(parentTaskIds)
    if (base.size === 0) return base
    const expand = groupsToExpand(tasks, labelFilter)
    if (expand.size === 0) return base
    const next = new Set(base)
    for (const id of expand) next.delete(id)
    return next
  }, [collapseChoice, labelFilter, parentTaskIds, projectId, tasks])

  // Quantas atividades podem ser expandidas ou fechadas de uma vez: os botões
  // da barra só ficam ativos quando há o que expandir ou fechar.
  const collapsedCount = useMemo(() => {
    let count = 0
    for (const id of parentTaskIds) {
      if (collapsedIds.has(id)) count += 1
    }
    return count
  }, [collapsedIds, parentTaskIds])
  const canExpandAll = collapsedCount > 0
  const canCollapseAll = collapsedCount < parentTaskIds.size

  /** Fecha (ou abre) todas as subtarefas de uma vez. */
  const handleSetAllCollapsed = useCallback(
    (collapsed: boolean) => {
      setCollapseChoice({ projectId, ids: collapsed ? new Set(parentTaskIds) : new Set() })
    },
    [parentTaskIds, projectId],
  )

  // Linhas da linha do tempo: cada tarefa com as suas subtarefas.
  const boardRows = useMemo(
    () => buildTimelineRows(tasks, collapsedIds, filteredTaskIds ?? undefined),
    [collapsedIds, filteredTaskIds, tasks],
  )
  const selectedTaskIds = useMemo(() => {
    const existing = new Set(tasks.map((task) => task.id))
    return selectedIds.filter((id) => existing.has(id))
  }, [selectedIds, tasks])

  const singleSelectedId = selectedTaskIds.length === 1 ? selectedTaskIds[0] : null
  const singleSelectedTask = singleSelectedId ? tasks.find((task) => task.id === singleSelectedId) ?? null : null
  // Linha do quadro que representa cada atividade (grupo recolhido: barra resumo).
  const representatives = useMemo(
    () => buildVisibleRepresentatives(tasks, collapsedIds),
    [collapsedIds, tasks],
  )
  // Visão das dependências: vínculos visíveis, papéis na cadeia e conflitos.
  const dependencyView = useMemo(
    () => buildDependencyView(dependencies, boardRows, representatives, effectiveRanges, singleSelectedId),
    [boardRows, dependencies, effectiveRanges, representatives, singleSelectedId],
  )
  // Número das atividades reais: os agrupamentos (tarefas com subtarefas) são
  // pulados, porque são apenas agrupamento.
  const activityNumbers = useMemo(() => buildActivityNumbers(tasks), [tasks])
  // Número exibido da atividade selecionada (0 = agrupamento, sem número).
  const selectedNumber = singleSelectedId ? activityNumbers.get(singleSelectedId) ?? 0 : 0
  // Atividade cujos detalhes estão abertos.
  const detailsTask = details?.task ?? null

  const replaceTasks = useCallback((next: TaskRow[]) => {
    tasksRef.current = next
    setTasks(next)
  }, [])

  const replaceDependencies = useCallback((next: DependencyRow[]) => {
    depsRef.current = next
    setDependencies(next)
  }, [])

  /**
   * Confere a permissao de edicao depois que o servidor recusa uma gravacao.
   *
   * O proprietario pode revogar a autorizacao a qualquer momento: quem
   * estava com o cronograma aberto descobre isso quando o banco barra a
   * gravacao (RLS). Aí o cronograma volta ao modo somente leitura, e o que
   * ficou pendente — nunca gravado — e descartado e recarregado do servidor.
   */
  async function recheckPermission() {
    try {
      const freshRole = await fetchProjectRole(projectId, userId, project?.owner_id)
      if (freshRole === 'owner' || freshRole === 'editor') return
      setRole(freshRole)
      setPermissionLost(true)
      discardPending()
      const [freshTasks, freshDependencies] = await Promise.all([
        listTasks(projectId),
        listDependencies(projectId),
      ])
      replaceTasks(freshTasks)
      replaceDependencies(freshDependencies)
    } catch {
      // Sem resposta do servidor: a tela segue como esta.
    }
  }

  // O banco recusa a gravacao quando o proprietario revoga a autorizacao:
  // a tela confere o papel e volta ao modo somente leitura. O registro no
  // autosave e feito uma vez; a conferencia usa os dados mais recentes.
  const recheckRef = useRef<() => void>(() => {})

  useEffect(() => {
    recheckRef.current = () => {
      void recheckPermission()
    }
  })

  useEffect(() => {
    registerPermissionDenied(() => recheckRef.current())
    return () => registerPermissionDenied(null)
  }, [registerPermissionDenied])

  // ----- Interações do quadro -----
  const handleSelectionChange = useCallback((ids: string[]) => {
    setSelectedIds(ids)
  }, [])

  // Esc limpa a seleção (fora dos diálogos, que tratam o Esc por conta).
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      // Um arraste em andamento já tratou o Esc (e cancelou o arraste).
      if (event.defaultPrevented) return
      if (document.querySelector('[role="dialog"]')) return
      setSelectedIds([])
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const handleToggleCollapse = useCallback(
    (id: string) => {
      setCollapseChoice((prev) => {
        const current = prev && prev.projectId === projectId ? prev.ids : new Set(parentTaskIds)
        const next = new Set(current)
        if (!next.delete(id)) next.add(id)
        return { projectId, ids: next }
      })
    },
    [parentTaskIds, projectId],
  )

  /** Abre o modal de detalhes da atividade; as anotações são carregadas pelo modal. */
  const openDetails = useCallback((id: string) => {
    const task = tasksRef.current.find((item) => item.id === id)
    if (!task) return
    setDetails({ task })
  }, [])

  /** Move a atividade (e as subtarefas) no tempo. */
  const handleMove = useCallback(
    (taskId: string, start: string, end: string) => {
      const current = tasksRef.current
      const { changed } = applyMovePeriod(current, taskId, start, end)
      if (changed.length === 0) return
      const byId = new Map(changed.map((task) => [task.id, task]))
      replaceTasks(current.map((task) => byId.get(task.id) ?? task))
      autosave.markTasksUpsert(changed)
    },
    [autosave, replaceTasks],
  )

  /** Redimensiona o período próprio da atividade. */
  const handleResize = useCallback(
    (taskId: string, start: string, end: string) => {
      const current = tasksRef.current
      const { changed } = applyResizePeriod(current, taskId, start, end)
      if (changed.length === 0) return
      replaceTasks(current.map((task) => (task.id === taskId ? changed[0] : task)))
      autosave.markTasksUpsert(changed)
    },
    [autosave, replaceTasks],
  )

  /**
   * Move só uma das pontas do período (o início ou o fim).
   *
   * É o que as etiquetas de data do quadro armado fazem: arrastar a
   * etiqueta do início mexe só no começo, a do fim só no fim.
   */
  const handleAdjustEdge = useCallback(
    (taskId: string, edge: 'start' | 'end', date: string) => {
      const current = tasksRef.current
      const { changed } = applyAdjustEdgePeriod(current, taskId, edge, date)
      if (changed.length === 0) return
      const byId = new Map(changed.map((task) => [task.id, task]))
      replaceTasks(current.map((task) => byId.get(task.id) ?? task))
      autosave.markTasksUpsert(changed)
    },
    [autosave, replaceTasks],
  )

  /**
   * Reordena a atividade entre os irmãos (subir/descer).
   *
   * A grade do SVAR permitia reordenar arrastando; com o quadro próprio a
   * reordenação acontece pelo diálogo de edição da atividade.
   */
  const handleReorder = useCallback(
    (taskId: string, mode: 'up' | 'down') => {
      const current = tasksRef.current
      const result = applyMoveTask(current, { id: taskId, mode })
      if (!result.ok) {
        setActionError(result.message)
        return
      }
      if (result.changed.length === 0) return
      replaceTasks(result.tasks)
      autosave.markTasksUpsert(result.changed)
    },
    [autosave, replaceTasks],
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
      // A hierarquia tem dois níveis: subtarefa não recebe subtarefa.
      if (parent.parent_id) {
        setActionError('Subtarefas não podem receber subtarefas: selecione uma atividade.')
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
        color: draft.color,
        position: nextPosition(current, newParentId),
        is_milestone: draft.is_milestone,
        sector_name: draft.sector_name,
        responsible_name: draft.responsible_name,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }
      replaceTasks([...current, newTask])
      autosave.markTaskUpsert(newTask)
      if (newParentId) {
        setCollapseChoice((prev) => {
          const current = prev && prev.projectId === projectId ? prev.ids : new Set(parentTaskIds)
          if (!current.has(newParentId)) return prev
          const next = new Set(current)
          next.delete(newParentId)
          return { projectId, ids: next }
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
        color: draft.color,
        is_milestone: hasKids ? false : draft.is_milestone,
        start_date: hasKids ? existing.start_date : draft.start_date,
        end_date: hasKids ? existing.end_date : draft.is_milestone ? draft.start_date : draft.end_date,
        sector_name: draft.sector_name,
        responsible_name: draft.responsible_name,
      }
      replaceTasks(base.map((task) => (task.id === existing.id ? merged : task)))
      const upserts = new Map<string, TaskRow>()
      for (const task of reparented) upserts.set(task.id, task)
      upserts.set(merged.id, merged)
      autosave.markTasksUpsert([...upserts.values()])

      // Campo "Depende de": o vínculo é gravado pelo id da atividade, nunca
      // pelo número exibido.
      const depsNow = depsRef.current
      const currentLinks = depsNow.filter((dep) => dep.successor_id === existing.id)
      const wanted = new Set(draft.predecessorIds)
      const added: DependencyRow[] = []
      for (const predecessorId of draft.predecessorIds) {
        if (currentLinks.some((dep) => dep.predecessor_id === predecessorId)) continue
        added.push({
          id: crypto.randomUUID(),
          project_id: projectId,
          predecessor_id: predecessorId,
          successor_id: existing.id,
          type: 'FS',
          lag: 0,
          created_at: new Date().toISOString(),
        })
      }
      const removed = currentLinks.filter((dep) => !wanted.has(dep.predecessor_id))
      if (added.length > 0 || removed.length > 0) {
        const removedIds = new Set(removed.map((dep) => dep.id))
        replaceDependencies([...depsNow.filter((dep) => !removedIds.has(dep.id)), ...added])
        for (const dep of added) autosave.markDependencyUpsert(dep)
        for (const dep of removed) autosave.markDependencyDelete(dep.id)
      }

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

  // ----- Render -----
  if (isLoading) {
    return <FullScreenLoader label="Carregando cronograma..." />
  }

  if (notFound) {
    return (
      <div className="mx-auto max-w-lg space-y-4 py-12 text-center">
        <h1 className="font-heading text-xl font-semibold">Cronograma não encontrado</h1>
        <p className="text-sm text-muted-foreground">O cronograma pode ter sido excluído ou o endereço está incorreto.</p>
        <Button nativeButton={false} render={<Link to="/" />} variant="outline">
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
        <Button nativeButton={false} render={<Link to="/" />} variant="outline">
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
          sectorOptions={labelOptions.sectors}
          responsibleOptions={labelOptions.responsibles}
          initial={{
            name: '',
            description: '',
            start_date: baseDate,
            end_date: baseDate,
            progress: 0,
            is_milestone: false,
            parent_id: taskDialog.parentId,
            color: TASK_PALETTE[0],
            sector_name: '',
            responsible_name: '',
            predecessorIds: [],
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
            dependencies={dependencies}
            sectorOptions={labelOptions.sectors}
            responsibleOptions={labelOptions.responsibles}
            numbers={activityNumbers}
            position={siblingPosition(tasks, task.id)}
            taskId={task.id}
            initial={{
              name: task.name,
              description: task.description,
              start_date: start,
              end_date: end,
              progress: task.progress,
              is_milestone: task.is_milestone,
              parent_id: task.parent_id ?? null,
              color: task.color ?? TASK_PALETTE[0],
              sector_name: task.sector_name ?? '',
              responsible_name: task.responsible_name ?? '',
              predecessorIds: dependencies
                .filter((dep) => dep.successor_id === task.id)
                .map((dep) => dep.predecessor_id),
            }}
            onSubmit={taskDialog.mode === 'edit' ? handleTaskSubmit : undefined}
            onReorder={taskDialog.mode === 'edit' ? (mode) => handleReorder(task.id, mode) : undefined}
            onClose={() => setTaskDialog(null)}
          />
        )
      }
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 px-4 pb-4 pt-4 sm:px-6">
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

      {permissionLost ? (
        <Alert className="shrink-0">
          <CircleAlert aria-hidden="true" />
          <AlertTitle>Autorização revogada</AlertTitle>
          <AlertDescription>
            O proprietário revogou sua autorização de edição. O cronograma voltou ao modo somente leitura e as
            alterações que estavam pendentes foram descartadas. Se a autorização for renovada, recarregue a página
            para voltar a editar.
          </AlertDescription>
        </Alert>
      ) : null}

      {autosave.status === 'error' && !permissionLost ? (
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
        <Card className="min-h-0 flex-1 gap-0 overflow-hidden bg-card py-0">
        <div className="flex shrink-0 flex-col gap-2 border-b border-border/60 bg-card p-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            {canEdit ? (
              <>
                {/* Criar */}
                <Button size="sm" onClick={() => openCreateTask(null)}>
                  <Plus aria-hidden="true" />
                  Nova atividade
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!singleSelectedTask || singleSelectedTask.is_milestone || !!singleSelectedTask.parent_id}
                  title={
                    !singleSelectedTask
                      ? 'Selecione uma atividade'
                      : singleSelectedTask.is_milestone
                        ? 'Marcos não podem receber subtarefas'
                        : singleSelectedTask.parent_id
                          ? 'Subtarefas não podem receber subtarefas: selecione uma atividade'
                          : 'Adicionar subtarefa à atividade selecionada'
                  }
                  onClick={() => singleSelectedTask && openCreateTask(singleSelectedTask.id)}
                >
                  <ListPlus aria-hidden="true" />
                  <span className="hidden sm:inline">Subtarefa</span>
                </Button>
                <div aria-hidden="true" className="mx-1 h-6 w-px shrink-0 bg-border" />
                {/* A seleção: número, nome e as ações da atividade escolhida. */}
                <div className="flex items-center gap-1.5 rounded-lg border border-border/60 bg-muted/30 px-1.5 py-1">
                  {singleSelectedTask ? (
                    <>
                      {selectedNumber ? (
                        <span className="inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-amber-400 text-[0.7rem] font-bold leading-none text-amber-950">
                          {selectedNumber}
                        </span>
                      ) : null}
                      <span
                        className="max-w-40 truncate text-sm font-medium"
                        title={singleSelectedTask.name}
                      >
                        {singleSelectedTask.name}
                      </span>
                    </>
                  ) : (
                    <span className="px-1 text-sm text-muted-foreground">
                      Nenhuma atividade selecionada
                    </span>
                  )}
                  <div aria-hidden="true" className="mx-0.5 h-5 w-px shrink-0 bg-border" />
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={!singleSelectedTask}
                    title="Editar a atividade selecionada"
                    onClick={() => singleSelectedTask && setTaskDialog({ mode: 'edit', taskId: singleSelectedTask.id })}
                  >
                    <Pencil aria-hidden="true" />
                    <span className="hidden sm:inline">Editar</span>
                  </Button>
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    disabled={selectedTaskIds.length === 0}
                    className="text-destructive hover:text-destructive"
                    title="Excluir a atividade selecionada"
                    aria-label="Excluir a atividade selecionada"
                    onClick={() => {
                      setDeleteMode('promote')
                      setDeleteConfirm(selectedTaskIds)
                    }}
                  >
                    <Trash2 aria-hidden="true" />
                  </Button>
                </div>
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
            <div aria-hidden="true" className="mx-1 h-6 w-px shrink-0 bg-border" />
            {/* Filtrar */}
            <span className="hidden text-xs text-muted-foreground xl:inline">Filtrar</span>
            <FilterSelect
              label="Setor"
              icon={<Building2 aria-hidden="true" />}
              options={filterOptions.sectors}
              selected={sectorFilter}
              onChange={setSectorFilter}
            />
            <FilterSelect
              label="Responsável"
              icon={<User aria-hidden="true" />}
              options={filterOptions.responsibles}
              selected={responsibleFilter}
              onChange={setResponsibleFilter}
            />
            {sectorFilter.length + responsibleFilter.length > 0 ? (
              <Button
                size="sm"
                variant="ghost"
                title="Limpar os filtros de setor e responsável"
                onClick={() => {
                  setSectorFilter([])
                  setResponsibleFilter([])
                }}
              >
                <X aria-hidden="true" />
                <span className="hidden sm:inline">Limpar filtros</span>
              </Button>
            ) : null}
          </div>

          {/* Visualizar */}
          <div className="flex items-center gap-1.5">
            <Button
              size="sm"
              variant={showDependencies ? 'secondary' : 'outline'}
              aria-pressed={showDependencies}
              title={
                showDependencies ? 'Ocultar as linhas de dependência' : 'Mostrar as dependências da atividade selecionada'
              }
              onClick={() => {
                const next = !showDependencies
                setShowDependencies(next)
                // "Mostrar todas" só existe com "Dependências" ligado:
                // desligar as dependências desliga as duas.
                if (!next) setShowAllDependencies(false)
              }}
            >
              <Link2 aria-hidden="true" />
              <span className="hidden sm:inline">Dependências</span>
            </Button>
            {showDependencies ? (
              <Button
                size="sm"
                variant={showAllDependencies ? 'secondary' : 'outline'}
                aria-pressed={showAllDependencies}
                title={
                  showAllDependencies
                    ? 'Mostrar apenas a cadeia da atividade selecionada'
                    : 'Mostrar todas as linhas de dependência'
                }
                onClick={() => {
                  const next = !showAllDependencies
                  setShowAllDependencies(next)
                  // Mostrar todas as linhas de dependência só faz sentido
                  // com as atividades à vista: fechadas, todos os vínculos se
                  // amontoam na linha do agrupamento e as linhas de
                  // dependência saem embaralhadas. Abrir tudo junto.
                  if (next) handleSetAllCollapsed(false)
                }}
              >
                <Layers aria-hidden="true" />
                <span className="hidden sm:inline">Mostrar todas</span>
              </Button>
            ) : null}
            <Button
              size="sm"
              variant={showTodayLine ? 'secondary' : 'outline'}
              aria-pressed={showTodayLine}
              title={
                showTodayLine ? 'Ocultar a linha do dia atual' : 'Mostrar a linha do dia atual'
              }
              onClick={() => setShowTodayLine((prev) => !prev)}
            >
              <AlignVerticalJustifyCenter aria-hidden="true" />
              <span className="hidden sm:inline">Hoje</span>
            </Button>
            {/* Divisoria entre os conjuntos de botoes da barra. */}
            <div aria-hidden="true" className="mx-1 h-6 w-px shrink-0 bg-border" />
            <GridControls
              showRowLines={showRowLines}
              onRowLinesChange={setShowRowLines}
              showColumnLines={showColumnLines}
              onColumnLinesChange={setShowColumnLines}
              showWeekLines={showWeekLines}
              onWeekLinesChange={setShowWeekLines}
            />
            <div aria-hidden="true" className="mx-1 h-6 w-px shrink-0 bg-border" />
            {/* Tela cheia: um botão só, que entra e sai. */}
            <Button
              size="icon-sm"
              variant="outline"
              title={isFullscreen ? 'Sair da tela cheia' : 'Tela cheia do gráfico (como F11)'}
              aria-label={isFullscreen ? 'Sair da tela cheia' : 'Tela cheia do gráfico'}
              onClick={() => (isFullscreen ? exitFullscreen() : enterFullscreen())}
            >
              {isFullscreen ? <Minimize2 aria-hidden="true" /> : <Maximize2 aria-hidden="true" />}
            </Button>
          </div>
        </div>

        <div className="relative min-h-0 w-full flex-1">
          <TimelineBoard
            rows={boardRows}
            dependencyView={dependencyView}
            activityNumbers={activityNumbers}
            selectedIds={selectedTaskIds}
            collapsedIds={collapsedIds}
            readonly={!canEdit}
            showDependencies={showDependencies}
            showAllDependencies={showAllDependencies}
            showRowLines={showRowLines}
            showColumnLines={showColumnLines}
            showWeekLines={showWeekLines}
            showTodayLine={showTodayLine}
            onLevelChange={handleLevelChange}
            onSelect={(id) => handleSelectionChange([id])}
            onClearSelection={() => handleSelectionChange([])}
            onToggleCollapse={handleToggleCollapse}
            onExpandAll={() => handleSetAllCollapsed(false)}
            onCollapseAll={() => handleSetAllCollapsed(true)}
            canExpandAll={canExpandAll}
            canCollapseAll={canCollapseAll}
            onMove={handleMove}
            onResize={handleResize}
            onAdjustEdge={handleAdjustEdge}
            onOpenDetails={openDetails}
          />
          {tasks.length === 0 || (filteredTaskIds !== null && boardRows.length === 0) ? (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-background/70 p-6">
              <p className="max-w-sm text-center text-sm text-muted-foreground">
                {tasks.length === 0
                  ? canEdit
                    ? 'Nenhuma atividade ainda. Use “Nova atividade” para começar ou crie um marco.'
                    : 'Este cronograma ainda não possui atividades.'
                  : 'Nenhuma atividade corresponde ao filtro. Ajuste os filtros de setor e responsável.'}
              </p>
            </div>
          ) : null}
        </div>

        {/* Legenda das dependências (sem cartão informativo). */}
        {showDependencies ? (
          <div className="cg-legend" aria-label="Legenda das dependências">
            <span className="cg-legend-item">
              <span className="cg-legend-dot cg-legend-dot-before" />
              Vem antes
            </span>
            <span className="cg-legend-item">
              <span className="cg-legend-dot cg-legend-dot-after" />
              Vem depois
            </span>
            <span className="cg-legend-item">
              <span className="cg-legend-line" />
              Começa junto ou depois
            </span>
            <span className="cg-legend-item">
              <span className="cg-legend-line cg-legend-line-dashed" />
              Começa antes do anterior
            </span>
          </div>
        ) : null}
        </Card>
      </div>

      {taskDialogNode}

      {detailsTask ? (
        <TaskDetailsModal
          task={detailsTask}
          progress={effectiveProgress.get(detailsTask.id) ?? detailsTask.progress}
          range={effectiveRanges.get(detailsTask.id) ?? null}
          userId={userId}
          canAnnotate={canEdit}
          onClose={() => setDetails(null)}
        />
      ) : null}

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
              // Recusa por permissao: o proprietario revogou a autorizacao.
              if (isPermissionError(err)) void recheckPermission()
              return err instanceof Error
                ? translateProjectError(err)
                : 'Não foi possível salvar os dados do cronograma.'
            }
          }}
          onClose={() => setProjectDialogOpen(false)}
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
          dependencies={dependencies}
          mode={deleteMode}
          onModeChange={setDeleteMode}
          onConfirm={confirmDeleteTasks}
          onClose={() => setDeleteConfirm(null)}
        />
      ) : null}
    </div>
  )
}
