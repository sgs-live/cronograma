import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  CircleAlert,
  ExternalLink,
  Eye,
  EyeOff,
  Info,
  LoaderCircle,
  Pencil,
  Plus,
  Share2,
  Trash2,
  X,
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
import { Label } from '@/components/ui/label'
import { FullScreenLoader } from '@/components/layout/FullScreenLoader'
import { useAuth } from '@/features/auth/auth-context'
import { CompositionGantt } from '@/features/gantt/svar/CompositionGantt'
import { useChartFullscreen } from '@/features/gantt/useChartFullscreen'
import { cn } from '@/lib/utils'
import { buildCompositionDataset, type CompositionSource } from '@/features/gantt/svar/compositionMapping'
import { ProjectFormDialog } from '@/features/schedules/components/ProjectFormDialog'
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
import { listGroups } from '@/services/groups'
import { listTasks } from '@/services/tasks'
import type {
  CompositionProjectLink,
  CompositionWithOwner,
  DependencyRow,
  GroupRow,
  ProjectRole,
  ProjectWithOwner,
  TaskRow,
} from '@/types/domain'
import { CompositionShareDialog } from './components/CompositionShareDialog'

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/

const ROLE_LABEL: Record<ProjectRole, string> = {
  owner: 'Proprietário',
  editor: 'Editor autorizado',
  viewer: 'Somente leitura',
}

interface ProjectDataset {
  tasks: TaskRow[]
  dependencies: DependencyRow[]
  groups: GroupRow[]
}

function errorText(err: unknown): string {
  if (err instanceof Error) return err.message
  return translateCompositionError(err)
}

function linkColor(link: CompositionProjectLink, index: number): string {
  if (link.color && HEX_COLOR.test(link.color)) return link.color
  return COMPOSITION_COLORS[index % COMPOSITION_COLORS.length]
}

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

  const [collapsedNodes, setCollapsedNodes] = useState<Set<string>>(new Set())
  const [locallyHidden, setLocallyHidden] = useState<Set<string>>(new Set())
  // Tela cheia da linha do tempo: equivale ao F11 e deixa visível apenas o gráfico.
  const { isFullscreen, containerRef, enter: enterFullscreen, exit: exitFullscreen } = useChartFullscreen()

  const [configBusy, setConfigBusy] = useState(false)
  const [configError, setConfigError] = useState<string | null>(null)
  const [editOpen, setEditOpen] = useState(false)
  const [shareOpen, setShareOpen] = useState(false)
  const [removeTarget, setRemoveTarget] = useState<CompositionProjectLink | null>(null)

  const [addProjectOpen, setAddProjectOpen] = useState(false)
  const [allProjects, setAllProjects] = useState<ProjectWithOwner[] | null>(null)
  const [projectsLoadError, setProjectsLoadError] = useState<string | null>(null)
  const [addProjectId, setAddProjectId] = useState('')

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
            const [tasks, dependencies, groups] = await Promise.all([
              listTasks(projectId),
              listDependencies(projectId),
              listGroups(projectId),
            ])
            return [projectId, { tasks, dependencies, groups }] as const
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

  const sources = useMemo<CompositionSource[]>(() => {
    if (!composition) return []
    return composition.composition_projects.map((link) => {
      const data = projectData[link.project_id]
      return {
        projectId: link.project_id,
        projectName: link.project?.name ?? 'Cronograma indisponível',
        color: link.color,
        visible: link.visible && !locallyHidden.has(link.project_id),
        tasks: data?.tasks ?? [],
        dependencies: data?.dependencies ?? [],
        groups: data?.groups ?? [],
      }
    })
  }, [composition, projectData, locallyHidden])

  const dataset = useMemo(() => buildCompositionDataset(sources, collapsedNodes), [sources, collapsedNodes])

  const visibleWithTasks = sources.filter((source) => source.visible && source.tasks.length > 0).length

  // A API do Gantt não é mais usada para zoom: os botões de lupa controlam a tela cheia.
  const handleApiReady = useCallback(() => {}, [])

  const handleOpenChange = useCallback((nodeId: string, open: boolean) => {
    setCollapsedNodes((prev) => {
      const next = new Set(prev)
      if (open) next.delete(nodeId)
      else next.add(nodeId)
      return next
    })
  }, [])

  function toggleVisibility(link: CompositionProjectLink) {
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
  }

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
      const [tasks, dependencies, groups] = await Promise.all([
        listTasks(projectId),
        listDependencies(projectId),
        listGroups(projectId),
      ])
      setProjectData((prev) => ({ ...prev, [projectId]: { tasks, dependencies, groups } }))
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
        <Button render={<Link to="/" />} variant="outline">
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
        <Button render={<Link to="/" />} variant="outline">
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
    <div className="space-y-4">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0 space-y-2">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="size-3.5" aria-hidden="true" />
            Painel
          </Link>
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-heading text-xl font-semibold tracking-tight break-words sm:text-2xl">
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
            </div>
            {composition.description ? (
              <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">{composition.description}</p>
            ) : null}
            <p className="text-xs text-muted-foreground">
              Proprietário: {composition.owner?.display_name ?? '—'} · {links.length} cronograma(s) · análise em modo
              somente leitura (os cronogramas de origem não são alterados)
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canEdit ? (
            <Button variant="outline" size="sm" onClick={() => setEditOpen(true)}>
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

      {!canEdit ? (
        <Alert>
          <Info aria-hidden="true" />
          <AlertTitle>Modo somente leitura</AlertTitle>
          <AlertDescription>
            Você pode navegar, alterar a escala, expandir ou recolher grupos e ocultar cronogramas temporariamente. A
            configuração da composição é restrita ao proprietário e aos editores autorizados.
          </AlertDescription>
        </Alert>
      ) : null}

      {configError ? (
        <Alert variant="destructive">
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

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div
          ref={containerRef}
          className={cn(
            'flex min-h-0 flex-col',
            isFullscreen && 'fixed inset-0 z-50 h-dvh w-screen bg-background',
          )}
        >
        <Card className={cn('gap-0 overflow-hidden bg-background py-0', isFullscreen && 'min-h-0 flex-1')}>
          <div className="flex flex-col gap-2 border-b p-2 sm:flex-row sm:items-center sm:justify-between">
            <p className="px-1 text-xs text-muted-foreground">
              Linha do tempo compartilhada — {visibleWithTasks} cronograma(s) visível(is)
            </p>
            <div className="flex items-center gap-1.5">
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

          <div className={cn('relative w-full', isFullscreen ? 'min-h-0 flex-1' : 'h-[64vh] min-h-[460px]')}>
            <CompositionGantt
              tasks={dataset.tasks}
              links={dataset.links}
              colorStyle={dataset.colorStyle}
              onApiReady={handleApiReady}
              onOpenChange={handleOpenChange}
            />
            {visibleWithTasks === 0 ? (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-background/75 p-6">
                <p className="max-w-sm text-center text-sm text-muted-foreground">
                  Nenhum cronograma visível com atividades. Exiba um cronograma no painel lateral ou verifique se os
                  cronogramas de origem possuem atividades.
                </p>
              </div>
            ) : null}
          </div>
        </Card>
        </div>

        <Card className="gap-3 bg-background p-4">
          <div className="space-y-1">
            <h2 className="font-heading text-sm font-semibold tracking-tight">Cronogramas da composição</h2>
            <p className="text-xs text-muted-foreground">
              {canEdit
                ? 'Ordene, altere as cores de identificação e defina a visibilidade. As alterações são salvas automaticamente.'
                : 'As cores identificam cada cronograma de origem. A ocultação feita aqui é apenas temporária.'}
            </p>
          </div>

          <ul className="space-y-2">
            {links.map((link, index) => {
              const data = projectData[link.project_id]
              const taskCount = data?.tasks.length ?? 0
              const color = linkColor(link, index)
              const visible = link.visible && !locallyHidden.has(link.project_id)
              const projectName = link.project?.name ?? 'Cronograma indisponível'
              return (
                <li key={link.id} className="rounded-lg border p-2.5">
                  <div className="flex items-center gap-2">
                    {canEdit ? (
                      <input
                        type="color"
                        aria-label={'Cor de identificação de ' + projectName}
                        title="Cor de identificação"
                        value={color}
                        onChange={(event) => handleColorChange(link.id, event.target.value)}
                        onBlur={(event) => handleColorCommit(link.id, event.target.value)}
                        className="size-7 shrink-0 cursor-pointer rounded border border-input bg-transparent p-0.5"
                      />
                    ) : (
                      <span
                        className="size-4 shrink-0 rounded"
                        style={{ backgroundColor: color }}
                        aria-hidden="true"
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className={'truncate text-sm font-medium ' + (visible ? '' : 'text-muted-foreground line-through')}>
                        {projectName}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        {taskCount} atividade(s)
                        {taskCount === 0 ? ' · sem atividades' : ''}
                      </p>
                    </div>
                    <Button
                      type="button"
                      size="icon-sm"
                      variant="ghost"
                      className="text-muted-foreground"
                      disabled={configBusy && canEdit}
                      title={visible ? 'Ocultar temporariamente' : 'Exibir na linha do tempo'}
                      aria-label={(visible ? 'Ocultar cronograma ' : 'Exibir cronograma ') + projectName}
                      onClick={() => toggleVisibility(link)}
                    >
                      {visible ? <Eye aria-hidden="true" /> : <EyeOff aria-hidden="true" />}
                    </Button>
                  </div>

                  {canEdit ? (
                    <div className="mt-2 flex items-center justify-between gap-1">
                      <div className="flex items-center gap-0.5">
                        <Button
                          type="button"
                          size="icon-sm"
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
                          size="icon-sm"
                          variant="ghost"
                          disabled={index === links.length - 1 || configBusy}
                          title="Mover para baixo"
                          aria-label={'Mover ' + projectName + ' para baixo'}
                          onClick={() => moveLink(link.id, 1)}
                        >
                          <ArrowDown aria-hidden="true" />
                        </Button>
                        {link.project ? (
                          <Button
                            size="icon-sm"
                            variant="ghost"
                            className="text-muted-foreground"
                            title="Abrir cronograma original"
                            aria-label={'Abrir cronograma original ' + projectName}
                            render={<Link to={'/projects/' + link.project_id} />}
                          >
                            <ExternalLink aria-hidden="true" />
                          </Button>
                        ) : null}
                      </div>
                      <Button
                        type="button"
                        size="icon-sm"
                        variant="ghost"
                        className="text-muted-foreground hover:text-destructive"
                        disabled={configBusy}
                        title="Remover da composição"
                        aria-label={'Remover ' + projectName + ' da composição'}
                        onClick={() => requestRemove(link)}
                      >
                        <X aria-hidden="true" />
                      </Button>
                    </div>
                  ) : null}
                </li>
              )
            })}
          </ul>

          {links.length === 0 ? (
            <p className="rounded-lg border border-dashed px-3 py-4 text-sm text-muted-foreground">
              Esta composição não possui cronogramas vinculados.
            </p>
          ) : null}

          {canEdit ? (
            <Button type="button" variant="outline" className="w-full" onClick={() => void openAddProjectDialog()}>
              <Plus aria-hidden="true" />
              Adicionar cronograma
            </Button>
          ) : null}
        </Card>
      </div>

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
                O cronograma <span className="font-medium text-foreground">{removeTarget.project?.name ?? 'selecionado'}</span>{' '}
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
