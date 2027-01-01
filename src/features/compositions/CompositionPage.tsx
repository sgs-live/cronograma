import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  AlignVerticalJustifyCenter,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  CircleAlert,
  ExternalLink,
  Eye,
  EyeOff,
  LoaderCircle,
  Maximize2,
  Minimize2,
  Pencil,
  Plus,
  Share2,
  Trash2,
  X,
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
import { Label } from '@/components/ui/label'
import { FullScreenLoader } from '@/components/layout/FullScreenLoader'
import { useHeaderSlots } from '@/components/layout/header-slots'
import { useAuth } from '@/features/auth/auth-context'
import { TimelineBoard } from '@/features/gantt/board/TimelineBoard'
import { useChartFullscreen } from '@/features/gantt/useChartFullscreen'
import { GridControls } from '@/features/schedules/components/GridControls'
import { TaskDetailsModal } from '@/features/schedules/components/TaskDetailsModal'
import { ProjectFormDialog } from '@/features/schedules/components/ProjectFormDialog'
import { cn } from '@/lib/utils'
import { computeEffectiveProgress, computeEffectiveRanges } from '@/domain/tasks'
import {
  buildActivityNumbers,
  buildDependencyView,
  buildTimelineRows,
  buildVisibleRepresentatives,
  type TimelineLevel,
} from '@/domain/timeline'
import { listDependencies } from '@/services/dependencies'
import {
  addCompositionProject,
  COMPOSITION_COLORS,
  fetchCompositionRole,
  getComposition,
  removeCompositionProject,
  saveCompositionProjectOrder,
  translateCompositionError,
  updateComposition,
  updateCompositionProject,
} from '@/services/compositions'
import { listProjects } from '@/services/projects'
import { listTasks } from '@/services/tasks'
import type {
  CompositionProjectLink,
  CompositionWithOwner,
  DependencyRow,
  ProjectRole,
  ProjectWithOwner,
  TaskRow,
} from '@/types/domain'
import {
  buildCompositionDataset,
  compositionParentIds,
  compositionSourceTasks,
  type CompositionSource,
} from './board/compositionDataset'
import { CompositionShareDialog } from './components/CompositionShareDialog'

const ROLE_LABEL: Record<ProjectRole, string> = {
  owner: 'Proprietário',
  editor: 'Editor autorizado',
  viewer: 'Somente leitura',
}

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/

interface ProjectDataset {
  tasks: TaskRow[]
  dependencies: DependencyRow[]
}

function errorText(err: unknown): string {
  if (err instanceof Error) return err.message
  return translateCompositionError(err)
}

function linkColor(link: CompositionProjectLink, index: number): string {
  if (link.color && HEX_COLOR.test(link.color)) return link.color
  return COMPOSITION_COLORS[index % COMPOSITION_COLORS.length]
}

/**
 * Composição: leitura comparada de vários cronogramas no mesmo quadro.
 *
 * A tela usa o mesmo quadro dos cronogramas específicos (coluna de
 * atividades à esquerda, linha do tempo à direita, meses com as semanas
 * de calendário que os atravessam). Cada
 * cronograma da composição entra como agrupamento, com a cor de
 * identificação; as atividades dele ficam abaixo, e a comparação entre os
 * cronogramas acontece na mesma linha do tempo.
 */
export function CompositionPage() {
  const { compositionId = '' } = useParams<{ compositionId: string }>()
  const { user } = useAuth()
  const userId = user?.id ?? ''

  const [composition, setComposition] = useState<CompositionWithOwner | null>(null)
  const [role, setRole] = useState<ProjectRole | null>(null)
  const [projectData, setProjectData] = useState<Record<string, ProjectDataset>>({})
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [notFound, setNotFound] = useState(false)

  /** Cronogramas ocultos na sessão (a ocultação não é salva). */
  const [locallyHidden, setLocallyHidden] = useState<Set<string>>(new Set())
  /** Atividade selecionada no quadro. */
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  /**
   * Linhas recolhidas. Nulo = o padrão (tudo que agrupa nasce recolhido);
   * depois que o usuário mexe, o conjunto passa a valer.
   */
  const [collapsedChoice, setCollapsedChoice] = useState<Set<string> | null>(null)

  // A comparação entre cronogramas não usa dependências: o quadro é lido
  // pelas atividades e pelos períodos, não pelos vínculos entre elas.
  // Grade do canvas: linhas horizontais, separadores de mês e semanas.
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
  // A linha do dia atual é uma marca à parte: nasce escondida.
  const [showTodayLine, setShowTodayLine] = useState(false)

  const [configBusy, setConfigBusy] = useState(false)
  const [configError, setConfigError] = useState<string | null>(null)
  const [editOpen, setEditOpen] = useState(false)
  const [shareOpen, setShareOpen] = useState(false)
  const [removeTarget, setRemoveTarget] = useState<CompositionProjectLink | null>(null)

  const [addProjectOpen, setAddProjectOpen] = useState(false)
  const [allProjects, setAllProjects] = useState<ProjectWithOwner[] | null>(null)
  const [projectsLoadError, setProjectsLoadError] = useState<string | null>(null)
  const [addProjectId, setAddProjectId] = useState('')

  // Tela cheia do gráfico: equivale ao F11 e deixa visível apenas o quadro.
  const { isFullscreen, containerRef, enter: enterFullscreen, exit: exitFullscreen } = useChartFullscreen()

  useEffect(() => {
    if (!compositionId || !userId) return
    let cancelled = false

    const load = async () => {
      try {
        const loaded = await getComposition(compositionId)
        if (cancelled) return
        if (!loaded) {
          setNotFound(true)
          setIsLoading(false)
          return
        }
        const loadedRole = await fetchCompositionRole(compositionId, userId, loaded.owner_id)
        const ids = loaded.composition_projects.map((link) => link.project_id)
        const entries = await Promise.all(
          ids.map(async (projectId) => {
            const [tasks, dependencies] = await Promise.all([
              listTasks(projectId),
              listDependencies(projectId),
            ])
            return [projectId, { tasks, dependencies }] as const
          }),
        )
        if (cancelled) return
        setComposition(loaded)
        setRole(loadedRole)
        setProjectData(Object.fromEntries(entries))
        setIsLoading(false)
      } catch (err) {
        if (cancelled) return
        setLoadError(err instanceof Error ? err.message : 'Não foi possível carregar a composição.')
        setIsLoading(false)
      }
    }

    void load()
    return () => {
      cancelled = true
    }
  }, [compositionId, userId])

  const canEdit = role === 'owner' || role === 'editor'

  /**
   * O cabeçalho do aplicativo carrega o título da composição, a seta de voltar
   * e as ações — como no cronograma específico, a tela não tem linha própria.
   */
  const { setSlots } = useHeaderSlots()
  useEffect(() => {
    if (!composition || !role) {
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
      replaceBrand: (
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
          <h1
            className="truncate font-heading text-xl font-bold tracking-tight text-foreground"
            title={composition.name}
          >
            {composition.name}
          </h1>
          <Badge variant={role === 'owner' ? 'default' : role === 'editor' ? 'secondary' : 'outline'}>
            {ROLE_LABEL[role]}
          </Badge>
          {configBusy ? (
            <span className="inline-flex items-center gap-1 text-xs text-muted-foreground" role="status">
              <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
              Salvando configuração...
            </span>
          ) : null}
          {composition.description ? (
            <span
              className="hidden max-w-md truncate text-xs text-muted-foreground lg:inline"
              title={composition.description}
            >
              {composition.description}
            </span>
          ) : null}
        </div>
      ),
      beforeUser: (
        <div className="flex flex-wrap items-center gap-2">
          {canEdit ? (
            <Button variant="outline" size="sm" onClick={() => setEditOpen(true)}>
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
      underUserName: role === 'owner' ? 'Proprietário' : null,
    })
    return () => setSlots({})
  }, [canEdit, composition, configBusy, role, setSlots])


  /**
   * Cronogramas da composição, na ordem em que aparecem no quadro. Cada um
   * traz as atividades e os vínculos do seu próprio cronograma.
   */
  const sources = useMemo<CompositionSource[]>(() => {
    if (!composition) return []
    return [...composition.composition_projects]
      .sort((a, b) => a.display_order - b.display_order)
      .map((link) => ({
        projectId: link.project_id,
        projectName: link.project?.name ?? 'Cronograma indisponível',
        color: link.color,
        visible: link.visible && !locallyHidden.has(link.project_id),
        tasks: projectData[link.project_id]?.tasks ?? [],
        dependencies: projectData[link.project_id]?.dependencies ?? [],
      }))
  }, [composition, locallyHidden, projectData])

  /**
   * A folha de caderno aberta na composição.
   *
   * A folha é a da atividade de origem: as anotações moram no cronograma de
   * origem, e a composição só as lê. O agrupamento (o cronograma) não tem
   * folha.
   */
  const [details, setDetails] = useState<{
    task: TaskRow
    progress: number
    range: { start: string | null; end: string | null } | null
  } | null>(null)

  /** Atividade de origem de cada linha da composição (a folha de caderno). */
  const sourceTasks = useMemo(() => compositionSourceTasks(sources), [sources])

  /** Progresso e período efetivos, como no cronograma de origem. */
  const sourceRanges = useMemo(
    () => computeEffectiveRanges([...sourceTasks.values()]),
    [sourceTasks],
  )
  const sourceProgress = useMemo(
    () => computeEffectiveProgress([...sourceTasks.values()]),
    [sourceTasks],
  )

  /**
   * Abre a folha de caderno da atividade (dois cliques no chip ou no nome
   * dela na coluna de atividades).
   */
  const openDetails = useCallback(
    (id: string) => {
      const task = sourceTasks.get(id)
      if (!task) return
      setDetails({
        task,
        progress: sourceProgress.get(task.id) ?? task.progress,
        range: sourceRanges.get(task.id) ?? null,
      })
    },
    [sourceTasks, sourceProgress, sourceRanges],
  )

  /** Atividades e vínculos de todos os cronogramas, já prefixedos. */
  const dataset = useMemo(() => buildCompositionDataset(sources), [sources])

  /** Linhas que agrupam outras: o cronograma e as atividades com subtarefas. */
  const parentIds = useMemo(() => compositionParentIds(dataset.tasks), [dataset.tasks])

  const collapsedIds = useMemo(() => collapsedChoice ?? parentIds, [collapsedChoice, parentIds])

  /**
   * Linhas do quadro. Na composição a hierarquia tem três degraus: o
   * cronograma (linha de tarefa), a atividade (linha de tarefa) e a
   * subtarefa da atividade (linha fina).
   */
  const boardRows = useMemo(
    () => buildTimelineRows(dataset.tasks, collapsedIds, undefined, { taskDepth: 1 }),
    [collapsedIds, dataset.tasks],
  )
  // Os cronogramas são as raízes do conjunto: cada cronograma é um
  // agrupamento e as atividades dele ficam abaixo.
  const groupIds = useMemo(
    () => new Set(dataset.tasks.filter((task) => task.parent_id === null).map((task) => task.id)),
    [dataset.tasks],
  )

  const effectiveRanges = useMemo(() => computeEffectiveRanges(dataset.tasks), [dataset.tasks])
  const representatives = useMemo(
    () => buildVisibleRepresentatives(dataset.tasks, collapsedIds),
    [collapsedIds, dataset.tasks],
  )
  const selectedTaskIds = useMemo(
    () => selectedIds.filter((id) => dataset.tasks.some((task) => task.id === id)),
    [dataset.tasks, selectedIds],
  )
  // Sem cadeia de dependências: nada escurece as outras linhas ao selecionar.
  const dependencyView = useMemo(
    () => buildDependencyView(dataset.dependencies, boardRows, representatives, effectiveRanges, null),
    [boardRows, dataset.dependencies, effectiveRanges, representatives],
  )
  const activityNumbers = useMemo(() => buildActivityNumbers(dataset.tasks), [dataset.tasks])

  const collapsedCount = useMemo(() => {
    let count = 0
    for (const id of parentIds) {
      if (collapsedIds.has(id)) count += 1
    }
    return count
  }, [collapsedIds, parentIds])
  const canExpandAll = collapsedCount > 0
  const canCollapseAll = collapsedCount < parentIds.size

  const handleToggleCollapse = useCallback(
    (id: string) => {
      setCollapsedChoice((prev) => {
        const current = prev ?? parentIds
        const next = new Set(current)
        if (!next.delete(id)) next.add(id)
        return next
      })
    },
    [parentIds],
  )

  const handleSetAllCollapsed = useCallback(
    (collapsed: boolean) => {
      setCollapsedChoice(collapsed ? new Set(parentIds) : new Set())
    },
    [parentIds],
  )

  const withConfig = useCallback(
    async (task: () => Promise<void>): Promise<boolean> => {
      setConfigBusy(true)
      setConfigError(null)
      try {
        await task()
        const refreshed = await getComposition(compositionId)
        if (refreshed) setComposition(refreshed)
        return true
      } catch (err) {
        setConfigError(errorText(err))
        const refreshed = await getComposition(compositionId).catch(() => null)
        if (refreshed) setComposition(refreshed)
        return false
      } finally {
        setConfigBusy(false)
      }
    },
    [compositionId],
  )

  function handleColorChange(linkId: string, value: string) {
    setComposition((prev) =>
      prev
        ? {
            ...prev,
            composition_projects: prev.composition_projects.map((link) =>
              link.id === linkId ? { ...link, color: value } : link,
            ),
          }
        : prev,
    )
  }

  function handleColorCommit(linkId: string, value: string) {
    void withConfig(() => updateCompositionProject(linkId, { color: value }))
  }

  function moveLink(linkId: string, direction: -1 | 1) {
    if (!composition) return
    const sorted = [...composition.composition_projects].sort((a, b) => a.display_order - b.display_order)
    const index = sorted.findIndex((link) => link.id === linkId)
    const target = index + direction
    if (index < 0 || target < 0 || target >= sorted.length) return

    const swapped = [...sorted]
    const temp = swapped[index]
    swapped[index] = swapped[target]
    swapped[target] = temp
    const renumbered = swapped.map((link, position) => ({ ...link, display_order: position }))
    setComposition({ ...composition, composition_projects: renumbered })
    void withConfig(() =>
      saveCompositionProjectOrder(renumbered.map((link) => ({ id: link.id, display_order: link.display_order }))),
    )
  }

  function requestRemove(link: CompositionProjectLink) {
    if (!composition) return
    if (composition.composition_projects.length <= 2) {
      setConfigError(
        'Uma composição precisa de pelo menos dois cronogramas. Para removê-la, exclua a composição no painel.',
      )
      return
    }
    setRemoveTarget(link)
  }

  async function confirmRemove() {
    if (!removeTarget) return
    const ok = await withConfig(() => removeCompositionProject(removeTarget.id))
    if (ok) setRemoveTarget(null)
  }

  async function openAddProjectDialog() {
    setAddProjectId('')
    setProjectsLoadError(null)
    setAllProjects(null)
    setAddProjectOpen(true)
    try {
      const list = await listProjects()
      setAllProjects(list)
    } catch {
      setProjectsLoadError('Não foi possível carregar os cronogramas disponíveis.')
    }
  }

  async function handleAddProject() {
    if (!addProjectId || !composition) return
    const projectId = addProjectId
    const order = composition.composition_projects.length
    const color = COMPOSITION_COLORS[order % COMPOSITION_COLORS.length]
    const ok = await withConfig(async () => {
      await addCompositionProject({ compositionId: composition.id, projectId, displayOrder: order, color })
      const [tasks, dependencies] = await Promise.all([listTasks(projectId), listDependencies(projectId)])
      setProjectData((prev) => ({ ...prev, [projectId]: { tasks, dependencies } }))
    })
    if (ok) {
      setAddProjectOpen(false)
      setAddProjectId('')
    }
  }

  if (isLoading) {
    return <FullScreenLoader label="Carregando composição..." />
  }

  if (notFound) {
    return (
      <div className="mx-auto max-w-lg space-y-4 py-12 text-center">
        <h1 className="font-heading text-xl font-semibold">Composição não encontrada</h1>
        <p className="text-sm text-muted-foreground">A composição pode ter sido excluída ou o endereço está incorreto.</p>
        <Button nativeButton={false} render={<Link to="/" />} variant="outline">
          <ArrowLeft aria-hidden="true" />
          Voltar ao painel
        </Button>
      </div>
    )
  }

  if (loadError || !composition || !role) {
    return (
      <div className="mx-auto max-w-lg space-y-4 py-12 text-center">
        <h1 className="font-heading text-xl font-semibold">Não foi possível abrir a composição</h1>
        <p className="text-sm text-muted-foreground">{loadError ?? 'Erro inesperado ao carregar os dados.'}</p>
        <Button nativeButton={false} render={<Link to="/" />} variant="outline">
          <ArrowLeft aria-hidden="true" />
          Voltar ao painel
        </Button>
      </div>
    )
  }

  const links = [...composition.composition_projects].sort((a, b) => a.display_order - b.display_order)
  const linkedProjectIds = new Set(links.map((link) => link.project_id))
  const availableProjects = (allProjects ?? [])
    .filter((project) => !linkedProjectIds.has(project.id))
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 px-4 pb-4 pt-4 sm:px-6">
      {configError ? (
        <Alert variant="destructive" className="shrink-0">
          <CircleAlert aria-hidden="true" />
          <AlertTitle>Alteração não concluída</AlertTitle>
          <AlertDescription className="flex items-start justify-between gap-3">
            <span>{configError}</span>
            <button
              type="button"
              onClick={() => setConfigError(null)}
              className="shrink-0 text-xs font-medium underline underline-offset-4"
            >
              Fechar
            </button>
          </AlertDescription>
        </Alert>
      ) : null}

      <div className="flex min-h-0 flex-1 flex-col gap-3">
        {/* Faixa dos cronogramas: uma linha compacta sobre o quadro. */}
        <div className="flex shrink-0 items-center gap-1.5 overflow-x-auto rounded-lg border bg-card p-1">
          {links.map((link, index) => {
            const data = projectData[link.project_id]
            const taskCount = data?.tasks.length ?? 0
            const color = linkColor(link, index)
            const visible = link.visible && !locallyHidden.has(link.project_id)
            const projectName = link.project?.name ?? 'Cronograma indisponível'
            return (
              <div
                key={link.id}
                className={cn(
                  'flex shrink-0 items-center gap-1.5 rounded-md border border-border/60 bg-accent/20 py-0.5 pl-1.5 pr-0.5',
                  !visible && 'opacity-50',
                )}
              >
                {canEdit ? (
                  <input
                    type="color"
                    aria-label={'Cor de identificação de ' + projectName}
                    title="Cor de identificação"
                    value={color}
                    onChange={(event) => handleColorChange(link.id, event.target.value)}
                    onBlur={(event) => handleColorCommit(link.id, event.target.value)}
                    className="size-3.5 shrink-0 cursor-pointer rounded border border-input bg-transparent p-0"
                  />
                ) : (
                  <span
                    className="size-3.5 shrink-0 rounded"
                    style={{ backgroundColor: color }}
                    aria-hidden="true"
                  />
                )}
                <span className="max-w-40 truncate text-xs font-medium" title={projectName}>
                  {projectName}
                </span>
                <span className="text-[10px] text-muted-foreground">{taskCount}</span>
                <span className="flex items-center">
                  {canEdit ? (
                    <>
                      <Button
                        type="button"
                        size="icon-xs"
                        variant="ghost"
                        disabled={index === 0 || configBusy}
                        title="Mover para cima"
                        aria-label={'Mover ' + projectName + ' para cima'}
                        onClick={() => moveLink(link.id, -1)}
                      >
                        <ArrowUp aria-hidden="true" />
                      </Button>
                      <Button
                        type="button"
                        size="icon-xs"
                        variant="ghost"
                        disabled={index === links.length - 1 || configBusy}
                        title="Mover para baixo"
                        aria-label={'Mover ' + projectName + ' para baixo'}
                        onClick={() => moveLink(link.id, 1)}
                      >
                        <ArrowDown aria-hidden="true" />
                      </Button>
                    </>
                  ) : null}
                  {link.project ? (
                    <Button
                      size="icon-xs"
                      variant="ghost"
                      className="text-muted-foreground"
                      title="Abrir cronograma original"
                      aria-label={'Abrir cronograma original ' + projectName}
                      nativeButton={false}
                      render={<Link to={'/projects/' + link.project_id} />}
                    >
                      <ExternalLink aria-hidden="true" />
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    size="icon-xs"
                    variant="ghost"
                    className="text-muted-foreground"
                    title={visible ? 'Ocultar temporariamente' : 'Exibir na linha do tempo'}
                    aria-label={(visible ? 'Ocultar cronograma ' : 'Exibir cronograma ') + projectName}
                    onClick={() => {
                      if (canEdit) {
                        void withConfig(() => updateCompositionProject(link.id, { visible: !link.visible }))
                        return
                      }
                      setLocallyHidden((prev) => {
                        const next = new Set(prev)
                        if (next.has(link.project_id)) next.delete(link.project_id)
                        else next.add(link.project_id)
                        return next
                      })
                    }}
                  >
                    {visible ? <Eye aria-hidden="true" /> : <EyeOff aria-hidden="true" />}
                  </Button>
                  {canEdit ? (
                    <Button
                      type="button"
                      size="icon-xs"
                      variant="ghost"
                      className="text-muted-foreground hover:text-destructive"
                      disabled={configBusy}
                      title="Remover da composição"
                      aria-label={'Remover ' + projectName + ' da composição'}
                      onClick={() => requestRemove(link)}
                    >
                      <X aria-hidden="true" />
                    </Button>
                  ) : null}
                </span>
              </div>
            )
          })}
          {canEdit ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="shrink-0"
              onClick={() => void openAddProjectDialog()}
            >
              <Plus aria-hidden="true" />
              Adicionar cronograma
            </Button>
          ) : null}
        </div>

        <div
          ref={containerRef}
          className={cn(
            'flex min-h-0 flex-1 flex-col',
            isFullscreen && 'fixed inset-0 z-50 h-dvh w-screen bg-background',
          )}
        >
          <Card className="min-h-0 flex-1 gap-0 overflow-hidden bg-card py-0">
            <div className="flex shrink-0 items-center justify-end gap-1.5 border-b border-border/60 bg-card p-2">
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

            <div className="relative min-h-0 w-full flex-1">
              <TimelineBoard
                rows={boardRows}
                groupIds={groupIds}
                dependencyView={dependencyView}
                activityNumbers={activityNumbers}
                selectedIds={selectedTaskIds}
                collapsedIds={collapsedIds}
                readonly
                sideHeadLabel="Cronogramas/Tarefas"
                showAfterColumn={false}
                showDependencies={false}
                showAllDependencies={false}
                showRowLines={showRowLines}
                showColumnLines={showColumnLines}
                showWeekLines={showWeekLines}
                showTodayLine={showTodayLine}
                onLevelChange={handleLevelChange}
                onSelect={(id) => setSelectedIds([id])}
                onClearSelection={() => setSelectedIds([])}
                onToggleCollapse={handleToggleCollapse}
                onExpandAll={() => handleSetAllCollapsed(false)}
                onCollapseAll={() => handleSetAllCollapsed(true)}
                canExpandAll={canExpandAll}
                canCollapseAll={canCollapseAll}
                onMove={() => {}}
                onResize={() => {}}
                onAdjustEdge={() => {}}
                onOpenDetails={openDetails}
              />
              {boardRows.length === 0 ? (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-background/70 p-6">
                  <p className="max-w-sm text-center text-sm text-muted-foreground">
                    Nenhum cronograma com atividades para exibir. Exiba um cronograma na faixa acima ou verifique
                    se os cronogramas de origem possuem atividades.
                  </p>
                </div>
              ) : null}
            </div>
          </Card>
        </div>

      </div>

      {details ? (
        <TaskDetailsModal
          task={details.task}
          progress={details.progress}
          range={details.range}
          userId={user?.id ?? ''}
          // A composição só lê: as anotações são do cronograma de origem.
          canAnnotate={false}
          onClose={() => setDetails(null)}
        />
      ) : null}

      {editOpen ? (
        <ProjectFormDialog
          title="Editar dados da composição"
          description="Altere o nome e a descrição exibidos para todos os usuários."
          submitLabel="Salvar alterações"
          initial={{ name: composition.name, description: composition.description }}
          onSubmit={async (values) => {
            try {
              const updated = await updateComposition(composition.id, values)
              setComposition((prev) => (prev ? { ...prev, ...updated } : prev))
              return null
            } catch (err) {
              return errorText(err)
            }
          }}
          onClose={() => setEditOpen(false)}
        />
      ) : null}

      {shareOpen ? (
        <CompositionShareDialog
          composition={{ id: composition.id, name: composition.name, owner: composition.owner }}
          onClose={() => setShareOpen(false)}
        />
      ) : null}

      {addProjectOpen ? (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open && !configBusy) setAddProjectOpen(false)
          }}
        >
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Adicionar cronograma</DialogTitle>
              <DialogDescription>
                Escolha um cronograma existente para incluir nesta visualização. O cronograma original não é alterado.
              </DialogDescription>
            </DialogHeader>

            {projectsLoadError ? (
              <Alert variant="destructive">
                <CircleAlert aria-hidden="true" />
                <AlertTitle>Erro ao carregar</AlertTitle>
                <AlertDescription>{projectsLoadError}</AlertDescription>
              </Alert>
            ) : allProjects === null ? (
              <p className="flex items-center gap-2 py-3 text-sm text-muted-foreground" role="status">
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                Carregando cronogramas...
              </p>
            ) : availableProjects.length === 0 ? (
              <p className="rounded-lg border border-dashed px-3 py-4 text-sm text-muted-foreground">
                Todos os cronogramas disponíveis já fazem parte desta composição.
              </p>
            ) : (
              <div className="space-y-1.5">
                <Label htmlFor="add-project-select">Cronograma</Label>
                <select
                  id="add-project-select"
                  value={addProjectId}
                  onChange={(event) => setAddProjectId(event.target.value)}
                  disabled={configBusy}
                  className="h-9 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  <option value="">Selecione...</option>
                  {availableProjects.map((project) => (
                    <option key={project.id} value={project.id}>
                      {project.name} — {project.owner?.display_name ?? 'proprietário desconhecido'}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setAddProjectOpen(false)} disabled={configBusy}>
                Cancelar
              </Button>
              <Button
                type="button"
                onClick={() => void handleAddProject()}
                disabled={!addProjectId || configBusy || allProjects === null}
              >
                {configBusy ? (
                  <>
                    <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                    Adicionando...
                  </>
                ) : (
                  <>
                    <Plus aria-hidden="true" />
                    Adicionar
                  </>
                )}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : null}

      {removeTarget ? (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open && !configBusy) setRemoveTarget(null)
          }}
        >
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Remover cronograma da composição?</DialogTitle>
              <DialogDescription>
                O cronograma{' '}
                <span className="font-medium text-foreground">{removeTarget.project?.name ?? 'selecionado'}</span>{' '}
                deixará de aparecer nesta visualização. O cronograma original, suas atividades e dependências não são
                alterados.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setRemoveTarget(null)} disabled={configBusy}>
                Cancelar
              </Button>
              <Button type="button" variant="destructive" onClick={() => void confirmRemove()} disabled={configBusy}>
                {configBusy ? (
                  <>
                    <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                    Removendo...
                  </>
                ) : (
                  <>
                    <Trash2 aria-hidden="true" />
                    Remover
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
