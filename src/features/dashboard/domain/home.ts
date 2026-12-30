import type { LucideIcon } from 'lucide-react'
import { buildActivityNumbers, type TimelineRow } from '@/domain/timeline'
import { computeEffectiveProgress, computeEffectiveRanges } from '@/domain/tasks'
import { formatDayMonthBR } from '@/lib/dates'
import type { ProjectRole, TaskRow } from '@/types/domain'

/**
 * Vistas do rail lateral da tela inicial.
 *
 * A distinção entre "meus", "compartilhados" e "demais" deixou de ser feita
 * por seções de texto: o papel do usuário aparece como selo no card.
 */
export type HomeView = 'projects' | 'compositions' | 'shared'

export const HOME_VIEW_TITLE: Record<HomeView, string> = {
  projects: 'Meus Cronogramas',
  compositions: 'Composições',
  shared: 'Compartilhados comigo',
}

/** Rótulo curto do papel do usuário sobre o item. */
export const ROLE_LABEL: Record<ProjectRole, string> = {
  owner: 'Dono',
  editor: 'Editor',
  viewer: 'Visualização',
}

/** Tom do selo de permissão: dono em destaque, os demais em aviso. */
export const ROLE_TONE: Record<ProjectRole, 'accent' | 'warn' | 'muted'> = {
  owner: 'accent',
  editor: 'warn',
  viewer: 'muted',
}

/** Linha do bloco de metadados do card. */
export type CardMetaRow = {
  icon: LucideIcon
  label: string
  value: string
  tone?: 'accent' | 'warn' | 'muted'
}

/** Ordenação da árvore de atividades. */
export type ActivitySort = 'board' | 'start' | 'progress'

/** Uma atividade e as subtarefas dela. */
export interface ActivityGroup {
  group: TimelineRow
  children: TimelineRow[]
  /**
   * Posição da atividade na ordem do quadro (1, 2, 3...).
   *
   * É o número que o card mostra: uma sequência estável das atividades, que
   * não muda quando a ordenação muda. Não é o número do quadro — lá quem
   * recebe número são as atividades reais (as que não têm subtarefas).
   */
  ordinal: number
}

/**
 * Agrupa as linhas do quadro em atividades e suas subtarefas.
 *
 * A hierarquia tem dois níveis: a atividade (que agrupa) e as subtarefas (que
 * são as atividades reais e as que recebem número no quadro).
 */
export function buildActivityGroups(rows: TimelineRow[]): ActivityGroup[] {
  const groups: ActivityGroup[] = []
  for (const row of rows) {
    if (row.kind === 'task') {
      groups.push({ group: row, children: [], ordinal: groups.length + 1 })
    } else if (groups.length > 0) {
      groups[groups.length - 1].children.push(row)
    }
  }
  return groups
}

/**
 * Ordena dentro da árvore: as atividades se ordenam entre si e as subtarefas
 * dentro da atividade. A hierarquia nunca se desmonta.
 */
export function sortActivityGroups(groups: ActivityGroup[], sort: ActivitySort): ActivityGroup[] {
  const compare = (a: TimelineRow, b: TimelineRow): number => {
    if (sort === 'start') {
      return String(a.start ?? '9999-12-31').localeCompare(String(b.start ?? '9999-12-31'))
    }
    if (sort === 'progress') return a.progress - b.progress
    return a.number - b.number
  }
  return [...groups]
    .sort((a, b) => compare(a.group, b.group))
    .map((entry) => ({
      group: entry.group,
      children: [...entry.children].sort(compare),
      ordinal: entry.ordinal,
    }))
}

/** Achata a árvore respeitando as atividades que estão abertas. */
export function flattenActivityGroups(
  groups: ActivityGroup[],
  expanded: ReadonlySet<string>,
): TimelineRow[] {
  const rows: TimelineRow[] = []
  for (const entry of groups) {
    rows.push(entry.group)
    if (!expanded.has(entry.group.id)) continue
    for (const child of entry.children) rows.push(child)
  }
  return rows
}

/** Período do cronograma: a união do período de todas as atividades. */
export function scheduleRange(tasks: TaskRow[]): { start: string | null; end: string | null } {
  const ranges = computeEffectiveRanges(tasks)
  let start: string | null = null
  let end: string | null = null
  for (const task of tasks) {
    const range = ranges.get(task.id)
    if (range?.start && (!start || range.start < start)) start = range.start
    if (range?.end && (!end || range.end > end)) end = range.end
  }
  return { start, end }
}

/**
 * Progresso do cronograma: a média das atividades reais.
 *
 * Só as atividades que recebem número no quadro entram (as que não têm
 * subtarefas): o número de uma atividade que agrupa é o resumo das suas
 * filhas, e contar as duas coisas seria contar o mesmo trabalho duas vezes.
 */
export function scheduleProgress(tasks: TaskRow[]): number {
  const progresses = computeEffectiveProgress(tasks)
  const numbers = buildActivityNumbers(tasks)
  let sum = 0
  let count = 0
  for (const task of tasks) {
    if (!numbers.has(task.id)) continue
    sum += progresses.get(task.id) ?? 0
    count += 1
  }
  return count === 0 ? 0 : Math.round(sum / count)
}

/** Uma linha da miniatura da linha do tempo. */
export interface TimelineLine {
  id: string
  name: string
  color: string
  start: string | null
  end: string | null
  progress: number
  /** Etiquetas de setor (só a linha da atividade). */
  labels: string[]
  isMilestone: boolean
  /** A linha agrupa outras (a atividade, ou o cronograma da composição). */
  isGroup: boolean
}

export function timelineLine(row: TimelineRow, isGroup: boolean): TimelineLine {
  return {
    id: row.id,
    name: row.title,
    color: row.color,
    start: row.start,
    end: row.end,
    progress: row.progress,
    labels: row.labels,
    isMilestone: row.task.is_milestone,
    isGroup,
  }
}

/** Todas as linhas do cronograma: delimitam a escala da linha do tempo. */
export function scheduleTimelineLines(groups: ActivityGroup[]): TimelineLine[] {
  const lines: TimelineLine[] = []
  for (const entry of groups) {
    lines.push(timelineLine(entry.group, true))
    for (const child of entry.children) lines.push(timelineLine(child, false))
  }
  return lines
}

/** As linhas que aparecem na miniatura: as atividades abertas trazem as filhas. */
export function visibleTimelineLines(
  groups: ActivityGroup[],
  expanded: ReadonlySet<string>,
): TimelineLine[] {
  const lines: TimelineLine[] = []
  for (const entry of groups) {
    lines.push(timelineLine(entry.group, true))
    if (!expanded.has(entry.group.id)) continue
    for (const child of entry.children) lines.push(timelineLine(child, false))
  }
  return lines
}

const MONTH_NAMES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez']

/** Um mês da escala da linha do tempo. */
export interface MonthTick {
  label: string
  year: number
  /** Primeiro mês da escala (mostra o ano). */
  isFirst: boolean
  /** Janeiro (marca a virada de ano). */
  isYearStart: boolean
}

/** Escala de meses do mini-gantt, do mês inicial ao final. */
export function monthTicks(start: string | null, end: string | null): MonthTick[] {
  if (!start || !end) return []
  const startYear = Number(start.slice(0, 4))
  const endYear = Number(end.slice(0, 4))
  const endMonth = Number(end.slice(5, 7))
  let month = Number(start.slice(5, 7))
  let year = startYear
  const ticks: MonthTick[] = []
  while (year < endYear || (year === endYear && month <= endMonth)) {
    ticks.push({ label: MONTH_NAMES[month - 1] ?? '', year, isFirst: false, isYearStart: month === 1 })
    month += 1
    if (month > 12) {
      month = 1
      year += 1
    }
  }
  if (ticks.length > 0) ticks[0].isFirst = true
  return ticks
}

/** Dia absoluto de uma data YYYY-MM-DD (sem fuso: o dia nunca muda). */
export function isoDayNumber(value: string | null | undefined): number | null {
  if (!value) return null
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return null
  return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])) / 86_400_000
}

/** Período legível: "05/01 → 28/03". */
export function formatPeriod(start: string | null, end: string | null): string {
  if (!start && !end) return 'Sem datas'
  if (start && end && start !== end) {
    return formatDayMonthBR(start) + ' → ' + formatDayMonthBR(end)
  }
  return formatDayMonthBR(start ?? end)
}

/** Iniciais do usuário, para o avatar do rodapé do rail. */
export function getInitials(name: string): string {
  const parts = name
    .split(/[\s@._-]+/)
    .map((part) => part.trim())
    .filter(Boolean)
  if (parts.length === 0) return '?'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}
