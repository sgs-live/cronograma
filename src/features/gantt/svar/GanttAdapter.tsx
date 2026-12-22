import { useCallback, useEffect, useMemo, useRef } from 'react'
import { Gantt, Willow, type IApi, type IColumnConfig, type ITask } from '@svar-ui/react-gantt'
import '@svar-ui/react-gantt/all.css'
import { buildGroupLabels, indexGroups } from '@/domain/groups'
import { formatISODate, todayISO } from '@/lib/dates'
import type { DependencyRow, GroupRow, TaskRow } from '@/types/domain'
import { buildColorStyle, buildSvarLinks, buildSvarTasks } from './mapping'

export interface MoveTaskPayload {
  id: string
  target?: string
  mode: string
  index?: number
}

export interface IndentTaskPayload {
  id: string
  mode: boolean
}

export interface GanttAdapterProps {
  tasks: TaskRow[]
  dependencies: DependencyRow[]
  /** Grupos do cronograma: definem a cor das atividades. */
  groups: GroupRow[]
  readonly: boolean
  collapsedIds: ReadonlySet<string>
  selectedIds: string[]
  highlightToday: boolean
  /** Exibe a tabela de atividades (colunas Atividade/Início/Término/%) ao lado do gráfico. */
  showGrid: boolean
  onApiReady: (api: IApi | null) => void
  onSelectionChange: (ids: string[]) => void
  onOpenChange: (id: string, open: boolean) => void
  onTaskInlineUpdate: (taskId: string, patch: Partial<ITask>) => void
  onLinkAdd: (sourceId: string, targetId: string) => void
  onLinkDelete: (linkId: string) => void
  onMoveTask: (payload: MoveTaskPayload) => void
  onIndentTask: (payload: IndentTaskPayload) => void
  onInvalidAction: (message: string) => void
  /** Retorna mensagem de erro se a dependência for inválida; null se permitida. */
  validateNewLink: (sourceId: string, targetId: string) => string | null
}

const BASE_COLUMNS: IColumnConfig[] = [
  { id: 'text', header: 'Atividade', flexgrow: 1, width: 240, editor: 'text' },
  { id: 'start', header: 'Início', width: 104, align: 'center', editor: 'datepicker' },
  { id: 'end', header: 'Término', width: 104, align: 'center', editor: 'datepicker' },
  { id: 'progress', header: '%', width: 52, align: 'center' },
]

const SCALES = [
  { unit: 'year', step: 1, format: '%Y' },
  { unit: 'month', step: 1, format: '%m/%Y' },
  { unit: 'day', step: 1, format: '%d' },
]

/**
 * Camada de integração com o SVAR React Gantt (núcleo MIT).
 * Todo o restante da aplicação conversa apenas com as props/callbacks deste adaptador.
 */
export function GanttAdapter(props: GanttAdapterProps) {
  const handlersRef = useRef(props)
  const apiRef = useRef<IApi | null>(null)
  const groupsIndex = useMemo(() => indexGroups(props.groups), [props.groups])

  useEffect(() => {
    handlersRef.current = props
  }, [props])

  useEffect(() => {
    return () => {
      handlersRef.current.onApiReady(null)
    }
  }, [])

  const handleInit = useCallback((api: IApi) => {
    apiRef.current = api
    handlersRef.current.onApiReady(api)

    // Criação e exclusão de tarefas acontecem apenas pelos nossos diálogos/botões.
    api.intercept('add-task', () => false)
    api.intercept('delete-task', () => false)
    // Alterações de vínculo são feitas por excluir + criar novamente.
    api.intercept('update-link', () => false)

    api.intercept('add-link', (ev) => {
      const link = ev.link
      if (!link || link.source == null || link.target == null) return false
      const source = String(link.source)
      const target = String(link.target)
      const error = handlersRef.current.validateNewLink(source, target)
      if (error) {
        handlersRef.current.onInvalidAction(error)
        return false
      }
      // A primeira versão contempla apenas dependências término-início (FS <-> e2s).
      link.type = 'e2s'
      return true
    })

    api.intercept('update-task', (ev) => {
      const task = ev.task
      if (task) {
        if (typeof task.text === 'string') {
          const trimmed = task.text.trim()
          if (!trimmed) {
            handlersRef.current.onInvalidAction('O nome da atividade não pode ficar vazio.')
            return false
          }
          task.text = trimmed.slice(0, 300)
        }
        if (typeof task.progress === 'number') {
          task.progress = Math.min(100, Math.max(0, Math.round(task.progress)))
        }
      }
      return true
    })

    api.on('update-task', (ev) => {
      if (ev.inProgress) return
      handlersRef.current.onTaskInlineUpdate(String(ev.id), ev.task ?? {})
    })

    api.on('add-link', (ev) => {
      const link = ev.link
      if (link && link.source != null && link.target != null) {
        handlersRef.current.onLinkAdd(String(link.source), String(link.target))
      }
    })

    api.on('delete-link', (ev) => {
      if (ev.id != null) handlersRef.current.onLinkDelete(String(ev.id))
    })

    api.on('open-task', (ev) => {
      if (ev.id != null) handlersRef.current.onOpenChange(String(ev.id), Boolean(ev.mode))
    })

    api.on('select-task', () => {
      const selected = api.getState().selected ?? []
      handlersRef.current.onSelectionChange(selected.map((id) => String(id)))
    })

    api.on('move-task', (ev) => {
      if (ev.inProgress) return
      if (ev.id == null || !ev.mode) return
      handlersRef.current.onMoveTask({
        id: String(ev.id),
        target: ev.target != null ? String(ev.target) : undefined,
        mode: String(ev.mode),
        index: typeof ev.index === 'number' ? ev.index : undefined,
      })
    })

    api.on('indent-task', (ev) => {
      if (ev.id == null) return
      handlersRef.current.onIndentTask({ id: String(ev.id), mode: Boolean(ev.mode) })
    })
  }, [])

  // A grade do SVAR descarta o campo "data" da tarefa; a coluna "Grupo" consulta o rotulo pelo id da linha.
  const groupLabels = useMemo(() => buildGroupLabels(props.tasks, groupsIndex), [props.tasks, groupsIndex])
  const columns = useMemo<IColumnConfig[]>(
    () => [
      { id: 'group', header: 'Grupo', width: 170, getter: (row) => groupLabels.get(String(row.id)) ?? '' },
      ...BASE_COLUMNS,
    ],
    [groupLabels],
  )

  const svarTasks = useMemo(() => buildSvarTasks(props.tasks, props.collapsedIds), [props.tasks, props.collapsedIds])
  const svarLinks = useMemo(() => buildSvarLinks(props.dependencies), [props.dependencies])
  const colorStyle = useMemo(() => buildColorStyle(props.tasks, props.groups), [props.tasks, props.groups])

  const highlightTime = useCallback(
    (date: Date) => {
      if (!props.highlightToday) return ''
      return formatISODate(date) === todayISO() ? 'cg-today' : ''
    },
    [props.highlightToday],
  )

  return (
    <div className="cg-gantt-host relative h-full w-full">
      {colorStyle ? <style>{colorStyle}</style> : null}
      <Willow fonts={false}>
        <Gantt
          tasks={svarTasks}
          links={svarLinks}
          selected={props.selectedIds}
          columns={columns}
          scales={SCALES}
          readonly={props.readonly}
          displayMode={props.showGrid ? 'all' : 'chart'}
          durationUnit="day"
          inclusiveEnd
          cellWidth={38}
          cellHeight={34}
          scaleHeight={44}
          zoom
          highlightTime={highlightTime}
          init={handleInit}
        />
      </Willow>
    </div>
  )
}
