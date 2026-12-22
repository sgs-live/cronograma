import type { ILink, ITask } from '@svar-ui/react-gantt'
import { computeEffectiveRanges } from '@/domain/tasks'
import { addDays, parseISODate } from '@/lib/dates'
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

export { LINK_TO_SVAR }
