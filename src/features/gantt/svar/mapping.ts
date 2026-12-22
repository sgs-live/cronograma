import type { ILink, ITask } from '@svar-ui/react-gantt'
import { computeEffectiveRanges } from '@/domain/tasks'
import { addDays, formatISODate, parseISODate, svarDateToISO, todayISO } from '@/lib/dates'
import type { DependencyRow, DependencyType, TaskRow } from '@/types/domain'

export type SvarLinkType = 'e2s' | 's2s' | 'e2e' | 's2e'

const LINK_TO_SVAR: Record<DependencyType, SvarLinkType> = {
  FS: 'e2s',
  SS: 's2s',
  FF: 'e2e',
  SF: 's2e',
}

export function clampProgress(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.min(100, Math.max(0, Math.round(value)))
}

/**
 * Converte as tarefas do banco para o modelo do SVAR.
 * - Datas do banco são inclusivas (YYYY-MM-DD); o SVAR usa fim exclusivo (dia seguinte, 00:00).
 * - O componente é usado com inclusiveEnd: a grade exibe e aceita a data final inclusiva.
 * - Tarefas com filhos tornam-se "summary" com datas derivadas dos filhos,
 *   preservando o período próprio da atividade (união dos dois).
 * - Marcos tornam-se "milestone" (somente data inicial).
 */
export function buildSvarTasks(tasks: TaskRow[], collapsedIds: ReadonlySet<string>): ITask[] {
  const byId = new Map(tasks.map((task) => [task.id, task]))
  const childrenByParent = new Map<string | null, TaskRow[]>()

  for (const task of tasks) {
    const parentKey = task.parent_id && byId.has(task.parent_id) ? task.parent_id : null
    const list = childrenByParent.get(parentKey)
    if (list) list.push(task)
    else childrenByParent.set(parentKey, [task])
  }
  for (const list of childrenByParent.values()) {
    list.sort((a, b) => a.position - b.position || a.created_at.localeCompare(b.created_at))
  }

  // Período efetivo: união do período próprio da tarefa com o dos descendentes.
  const effectiveRanges = computeEffectiveRanges(tasks)

  const result: ITask[] = []

  const visit = (task: TaskRow) => {
    const children = childrenByParent.get(task.id) ?? []
    const isSummary = children.length > 0
    const parent = task.parent_id && byId.has(task.parent_id) ? task.parent_id : undefined

    if (isSummary) {
      const range = effectiveRanges.get(task.id) ?? { start: task.start_date, end: task.end_date }
      const startISO = range.start ?? task.start_date
      const endISO = range.end ?? task.end_date
      result.push({
        id: task.id,
        text: task.name,
        type: 'summary',
        start: startISO ? parseISODate(startISO) : null,
        end: endISO ? addDays(parseISODate(endISO), 1) : null,
        progress: clampProgress(task.progress),
        open: !collapsedIds.has(task.id),
        parent,
        details: task.description || undefined,
      })
    } else if (task.is_milestone) {
      result.push({
        id: task.id,
        text: task.name,
        type: 'milestone',
        start: task.start_date ? parseISODate(task.start_date) : null,
        parent,
        details: task.description || undefined,
      })
    } else {
      const startDate = task.start_date ? parseISODate(task.start_date) : null
      const endDate = task.end_date ? addDays(parseISODate(task.end_date), 1) : startDate ? addDays(startDate, 1) : null
      result.push({
        id: task.id,
        text: task.name,
        type: 'task',
        start: startDate,
        end: endDate,
        progress: clampProgress(task.progress),
        parent,
        details: task.description || undefined,
      })
    }

    for (const child of children) visit(child)
  }

  for (const root of childrenByParent.get(null) ?? []) visit(root)
  return result
}

export function buildSvarLinks(dependencies: DependencyRow[]): ILink[] {
  return dependencies.map((dep) => ({
    id: dep.id,
    source: dep.predecessor_id,
    target: dep.successor_id,
    type: LINK_TO_SVAR[(dep.type as DependencyType) in LINK_TO_SVAR ? (dep.type as DependencyType) : 'FS'],
    ...(dep.lag ? { lag: dep.lag } : {}),
  }))
}

/**
 * Aplica um patch vindo do SVAR (evento update-task) sobre a tarefa do domínio.
 * Retorna null quando nada mudou ou quando o patch não é aplicável.
 */
export function applySvarTaskPatch(existing: TaskRow, patch: Partial<ITask>, taskHasChildren: boolean): TaskRow | null {
  const next: TaskRow = { ...existing }

  if (typeof patch.text === 'string') {
    const name = patch.text.trim().slice(0, 300)
    if (!name) return null
    next.name = name
  }

  if (taskHasChildren) {
    // Datas de tarefas resumo são derivadas dos filhos; apenas o progresso pode ser editado.
    if (patch.progress !== undefined && typeof patch.progress === 'number' && Number.isFinite(patch.progress)) {
      next.progress = clampProgress(patch.progress)
    }
    return sameTask(existing, next) ? null : next
  }

  const datesTouched =
    patch.start !== undefined || patch.end !== undefined || patch.duration !== undefined

  if (existing.is_milestone) {
    next.progress = 0
    if (datesTouched) {
      const startISO = svarDateToISO(patch.start) ?? existing.start_date ?? todayISO()
      next.start_date = startISO
      next.end_date = startISO
    }
  } else {
    if (datesTouched) {
      let startISO = existing.start_date
      if (patch.start !== undefined) {
        startISO = svarDateToISO(patch.start) ?? startISO
      }
      if (!startISO) {
        startISO = svarDateToISO(patch.end) ?? todayISO()
      }
      const startDate = parseISODate(startISO)

      let endDate: Date = existing.end_date ? parseISODate(existing.end_date) : startDate
      if (patch.end !== undefined) {
        // patch.end é o início do dia seguinte ao último dia (fim exclusivo)
        const endExclusive = svarDateToISO(patch.end)
        if (endExclusive) endDate = addDays(parseISODate(endExclusive), -1)
      }
      if (patch.start !== undefined && patch.end === undefined && typeof patch.duration === 'number') {
        endDate = addDays(startDate, Math.max(0, Math.round(patch.duration)) - 1)
      }
      if (endDate.getTime() < startDate.getTime()) endDate = startDate

      next.start_date = startISO
      next.end_date = formatISODate(endDate)
    }

    if (patch.progress !== undefined && typeof patch.progress === 'number' && Number.isFinite(patch.progress)) {
      next.progress = clampProgress(patch.progress)
    }
  }

  return sameTask(existing, next) ? null : next
}

function sameTask(a: TaskRow, b: TaskRow): boolean {
  return (
    a.name === b.name &&
    a.start_date === b.start_date &&
    a.end_date === b.end_date &&
    a.progress === b.progress &&
    a.parent_id === b.parent_id &&
    a.position === b.position &&
    a.is_milestone === b.is_milestone
  )
}

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/

/** CSS dinâmico para aplicar a cor de identificação de cada tarefa na barra do SVAR. */
export function buildColorStyle(tasks: TaskRow[]): string {
  const byId = new Map(tasks.map((task) => [task.id, task]))

  // Cor efetiva: a propria cor da atividade ou, quando ausente, a do ancestral mais proximo.
  const effectiveColor = (task: TaskRow): string | null => {
    const visited = new Set<string>()
    let current: TaskRow | undefined = task
    while (current && !visited.has(current.id)) {
      visited.add(current.id)
      if (current.color && HEX_COLOR.test(current.color)) return current.color
      current = current.parent_id ? byId.get(current.parent_id) : undefined
    }
    return null
  }

  const rules: string[] = []
  for (const task of tasks) {
    const color = effectiveColor(task)
    if (!color) continue
    const bar = 'background-color:' + color + ';border-color:rgba(15,23,42,.25);'

    // Barra no gráfico. O SVAR prefixa o id da atividade com ":" no DOM.
    rules.push('.cg-gantt-host .wx-bar[data-task-id="' + task.id + '"]{' + bar + '}')
    rules.push('.cg-gantt-host .wx-bar[data-task-id=":' + task.id + '"]{' + bar + '}')

    // Marcador de cor na tabela, ao lado do nome da atividade.
    const dot =
      'content:"";display:inline-block;width:8px;height:8px;margin-right:6px;border-radius:9999px;' +
      'background-color:' +
      color +
      ';vertical-align:middle;flex-shrink:0;'
    const cellSelector = [
      '.cg-gantt-host .wx-cell[data-row-id="' + task.id + '"][data-col-id=":text"] .wx-text::before',
      '.cg-gantt-host .wx-cell[data-row-id="' + task.id + '"][data-col-id="text"] .wx-text::before',
      '.cg-gantt-host .wx-cell[data-row-id=":' + task.id + '"][data-col-id=":text"] .wx-text::before',
      '.cg-gantt-host .wx-cell[data-row-id=":' + task.id + '"][data-col-id="text"] .wx-text::before',
    ].join(',')
    rules.push(cellSelector + '{' + dot + '}')
  }
  return rules.join('')
}

export { LINK_TO_SVAR }
