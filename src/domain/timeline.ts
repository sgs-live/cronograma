import type { TaskRow } from '@/types/domain'
import { computeEffectiveProgress, computeEffectiveRanges } from '@/domain/tasks'
import { NEUTRAL_TASK_COLOR } from '@/domain/colors'

/**
 * Linha do tempo do cronograma.
 *
 * O quadro tem uma única visualização, no formato do desenho de referência:
 * uma coluna de atividades à esquerda e, à direita, a linha do tempo em
 * meses com quatro semanas cada (W1..W4). Cada tarefa ocupa uma linha com
 * sua barra e o nome do responsável; as subtarefas vêm abaixo, com barras
 * mais claras e os elos de dependência entre elas.
 */

export type TimelineKind = 'task' | 'subtask'

export interface TimelineRow {
  /** Id da atividade. */
  id: string
  kind: TimelineKind
  /** Atividade correspondente à linha. */
  task: TaskRow
  /** Nível na hierarquia (0 = tarefa). */
  depth: number
  /** Nome exibido na coluna de atividades. */
  title: string
  /** Cor da linha: a tarefa usa a cor saturada, a subtarefa o tom claro. */
  color: string
  /** Cor do grupo (tarefa) a que a linha pertence. */
  groupColor: string
  /** Texto exibido sobre a barra da tarefa (responsável). */
  label: string | null
  /** Período da barra (YYYY-MM-DD, fim inclusivo). */
  start: string | null
  end: string | null
  progress: number
  /** A linha tem subtarefas que podem ser recolhidas. */
  hasChildren: boolean
  /** Altura da linha em pixels. */
  height: number
  /** Peso da linha: a tarefa vale duas unidades, a subtarefa uma. */
  units: number
}

/** Altura de referência de uma linha de subtarefa (uma unidade). */
export const SUBTASK_ROW_HEIGHT = 26
/** A linha de tarefa vale duas unidades de subtarefa. */
export const TASK_ROW_HEIGHT = SUBTASK_ROW_HEIGHT * 2
/**
 * Quantidade de linhas (unidades) que cabem na altura do gráfico sem rolagem.
 * A tarefa conta como duas unidades e a subtarefa como uma.
 */
export const MAX_VISIBLE_UNITS = 25
/** Quantidade de meses que cabem na largura do gráfico sem rolagem. */
export const MAX_VISIBLE_MONTHS = 8
/** Largura de referência de um mês, usada antes de a área do gráfico ser medida. */
export const DEFAULT_MONTH_WIDTH = 210
/**
 * Respiro à direita da linha do tempo.
 *
 * Sem ele, a barra que termina na última coluna encosta no limite do SVG e o
 * ponto de dependência (e o punho de redimensionamento) ficam cortados.
 */
export const TIMELINE_RIGHT_PADDING = 24

const HEX = /^#[0-9a-f]{6}$/i

/** Converte uma cor hexadecimal em HSL. */
function hexToHsl(hex: string): { h: number; s: number; l: number } {
  const r = parseInt(hex.slice(1, 3), 16) / 255
  const g = parseInt(hex.slice(3, 5), 16) / 255
  const b = parseInt(hex.slice(5, 7), 16) / 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  const d = max - min
  if (d === 0) return { h: 0, s: 0, l }
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
  let h: number
  if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6
  else if (max === g) h = ((b - r) / d + 2) / 6
  else h = ((r - g) / d + 4) / 6
  return { h: h * 360, s, l }
}

/** Converte HSL em hexadecimal. */
function hslToHex(h: number, s: number, l: number): string {
  const c = (1 - Math.abs(2 * l - 1)) * s
  const hp = (((h % 360) + 360) % 360) / 60
  const x = c * (1 - Math.abs((hp % 2) - 1))
  const m = l - c / 2
  let rgb: [number, number, number]
  if (hp < 1) rgb = [c, x, 0]
  else if (hp < 2) rgb = [x, c, 0]
  else if (hp < 3) rgb = [0, c, x]
  else if (hp < 4) rgb = [0, x, c]
  else if (hp < 5) rgb = [x, 0, c]
  else rgb = [c, 0, x]
  const toHex = (value: number) =>
    Math.round((value + m) * 255)
      .toString(16)
      .padStart(2, '0')
  return '#' + toHex(rgb[0]) + toHex(rgb[1]) + toHex(rgb[2])
}

/**
 * Tom claro de uma cor, usado nas barras das subtarefas.
 *
 * O tom claro mantém o matiz e leva a luminosidade e a saturação um pouco
 * acima, como no desenho de referência.
 */
export function lightenColor(hex: string): string {
  if (!HEX.test(hex)) return hex
  const { h, s, l } = hexToHsl(hex)
  const nextS = Math.min(1, s + 0.12)
  const nextL = Math.min(0.86, l + 0.12)
  return hslToHex(h, nextS, nextL)
}

/**
 * Tom bem claro de uma cor, usado nas etiquetas de data do arraste.
 *
 * É mais claro que o tom das subtarefas: no roxo (#7c3aed) vira #c9b0ff,
 * tom que destaca a etiqueta sobre o fundo do gráfico.
 */
export function softTintColor(hex: string): string {
  if (!HEX.test(hex)) return hex
  const { h, s, l } = hexToHsl(hex)
  const nextS = Math.min(1, s + 0.167)
  const nextL = Math.min(0.85, l + 0.267)
  return hslToHex(h, nextS, nextL)
}

/** Cor base da atividade: a cor da própria tarefa, ou a cor neutra. */
export function baseTaskColor(task: TaskRow): string {
  if (task.color) return task.color
  return NEUTRAL_TASK_COLOR
}


/**
 * Linhas da linha do tempo.
 *
 * Cada tarefa (nível 0) abre uma linha com a sua barra; as subtarefas vêm
 * logo abaixo, com o tom claro da tarefa e recuadas quando o responsável
 * recolhe a tarefa.
 */
export function buildTimelineRows(
  tasks: TaskRow[],
  collapsedIds: ReadonlySet<string> = new Set<string>(),
): TimelineRow[] {
  const ranges = computeEffectiveRanges(tasks)
  // O chip da tarefa é um resumo: segue o progresso das subtarefas.
  const progresses = computeEffectiveProgress(tasks)
  const byId = new Map(tasks.map((task) => [task.id, task]))

  const childrenOf = new Map<string | null, TaskRow[]>()
  for (const task of tasks) {
    const parentKey = task.parent_id && byId.has(task.parent_id) ? task.parent_id : null
    const list = childrenOf.get(parentKey)
    if (list) list.push(task)
    else childrenOf.set(parentKey, [task])
  }
  for (const list of childrenOf.values()) {
    list.sort((a, b) => a.position - b.position || a.created_at.localeCompare(b.created_at))
  }

  const roots = childrenOf.get(null) ?? []
  const rows: TimelineRow[] = []

  const visit = (task: TaskRow, depth: number, baseColor: string) => {
    const range = ranges.get(task.id)
    const isTask = depth === 0
    rows.push({
      id: task.id,
      kind: isTask ? 'task' : 'subtask',
      task,
      depth,
      title: task.name,
      color: isTask ? baseColor : lightenColor(baseColor),
      groupColor: baseColor,
      label: isTask ? task.responsible_name?.trim() || null : null,
      start: range?.start ?? task.start_date,
      end: range?.end ?? task.end_date,
      progress: progresses.get(task.id) ?? task.progress,
      hasChildren: (childrenOf.get(task.id)?.length ?? 0) > 0,
      height: isTask ? TASK_ROW_HEIGHT : SUBTASK_ROW_HEIGHT,
      units: isTask ? 2 : 1,
    })
    if (collapsedIds.has(task.id)) return
    for (const child of childrenOf.get(task.id) ?? []) {
      visit(child, depth + 1, baseColor)
    }
  }

  for (const root of roots) {
    visit(root, 0, baseTaskColor(root))
  }

  return rows
}

/**
 * Ajusta a altura das linhas à altura disponível no gráfico.
 *
 * - Até `MAX_VISIBLE_UNITS` unidades (a tarefa vale duas, a subtarefa uma):
 *   as linhas crescem proporcionalmente e ocupam toda a altura, sem sobra.
 * - Acima disso: cada unidade mantém a altura de referência e a área de
 *   linhas passa a rolar na vertical.
 */
export function fitTimelineRows(rows: TimelineRow[], availableHeight: number): TimelineRow[] {
  const totalUnits = rows.reduce((total, row) => total + row.units, 0)
  if (totalUnits === 0 || availableHeight <= 0) return rows
  const unitHeight = availableHeight / Math.min(totalUnits, MAX_VISIBLE_UNITS)
  return rows.map((row) => ({ ...row, height: row.units * unitHeight }))
}

export interface TimelineMonth {
  key: string
  /** Rótulo do mês, como "Janeiro". */
  label: string
  year: number
  month: number
  /** Primeiro e último dia do mês (YYYY-MM-DD). */
  startISO: string
  endISO: string
  /** Quantidade de dias do mês. */
  days: number
  /** Posição e largura do mês na linha do tempo. */
  x: number
  width: number
}

export interface TimelineScale {
  months: TimelineMonth[]
  /** Largura total da linha do tempo. */
  width: number
  /** Altura total das linhas. */
  height: number
}

const MONTH_NAMES = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
]

export const MONTH_NAME = MONTH_NAMES

/** Índice do dia (dias desde 1970-01-01) de uma data YYYY-MM-DD. */
export function dayIndex(iso: string): number {
  const [year, month, day] = iso.split('-').map(Number)
  return Math.floor(Date.UTC(year, month - 1, day) / 86400000)
}

/** Data YYYY-MM-DD de um índice de dia. */
export function dateFromDayIndex(index: number): string {
  const date = new Date(index * 86400000)
  const year = date.getUTCFullYear()
  const month = String(date.getUTCMonth() + 1).padStart(2, '0')
  const day = String(date.getUTCDate()).padStart(2, '0')
  return year + '-' + month + '-' + day
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate()
}

/**
 * Escala da linha do tempo: meses de largura fixa, como no desenho de
 * referência, onde cada mês traz as semanas W1..W4.
 */
export function buildTimelineScale(rows: TimelineRow[], availableWidth = 0): TimelineScale {
  let min = Number.POSITIVE_INFINITY
  let max = Number.NEGATIVE_INFINITY
  for (const row of rows) {
    if (row.start) min = Math.min(min, dayIndex(row.start))
    if (row.end) max = Math.max(max, dayIndex(row.end))
  }
  if (!Number.isFinite(min) || !Number.isFinite(max)) {
    const today = Math.floor(Date.now() / 86400000)
    min = today
    max = today
  }

  const first = new Date(min * 86400000)
  const last = new Date(max * 86400000)
  const periods: Omit<TimelineMonth, 'x' | 'width'>[] = []
  let year = first.getUTCFullYear()
  let month = first.getUTCMonth() + 1
  const lastYear = last.getUTCFullYear()
  const lastMonth = last.getUTCMonth() + 1

  while (year < lastYear || (year === lastYear && month <= lastMonth)) {
    const days = daysInMonth(year, month)
    periods.push({
      key: year + '-' + String(month).padStart(2, '0'),
      label: MONTH_NAMES[month - 1],
      year,
      month,
      startISO: dateFromDayIndex(Date.UTC(year, month - 1, 1) / 86400000),
      endISO: dateFromDayIndex(Date.UTC(year, month - 1, days) / 86400000),
      days,
    })
    month += 1
    if (month > 12) {
      month = 1
      year += 1
    }
  }

  // A largura acompanha a área disponível: até MAX_VISIBLE_MONTHS meses
  // ocupam todo o espaço (compartilhado equitativamente); acima disso a
  // linha do tempo passa a rolar na horizontal.
  const monthWidth =
    availableWidth > TIMELINE_RIGHT_PADDING && periods.length > 0
      ? (availableWidth - TIMELINE_RIGHT_PADDING) / Math.min(periods.length, MAX_VISIBLE_MONTHS)
      : DEFAULT_MONTH_WIDTH

  const months: TimelineMonth[] = periods.map((period, index) => ({
    ...period,
    x: index * monthWidth,
    width: monthWidth,
  }))

  const height = rows.reduce((total, row) => total + row.height, 0)
  return { months, width: months.length * monthWidth, height }
}

/** Posição horizontal (px) de uma data na escala. */
export function xOfDate(scale: TimelineScale, iso: string): number {
  const index = dayIndex(iso)
  for (const month of scale.months) {
    const start = dayIndex(month.startISO)
    if (index >= start && index < start + month.days) {
      return month.x + ((index - start) / month.days) * month.width
    }
  }
  return index < dayIndex(scale.months[0]?.startISO ?? iso) ? 0 : scale.width
}

/** Posição horizontal do fim de uma barra (dia seguinte, exclusivo). */
export function xOfEnd(scale: TimelineScale, iso: string): number {
  return xOfDate(scale, dateFromDayIndex(dayIndex(iso) + 1))
}

/** Divisórias de semana dentro de um mês (W1..W4). */
export function weekDividers(month: TimelineMonth): number[] {
  return [1, 2, 3].map((index) => month.x + (index / 4) * month.width)
}

export interface VisibleLink {
  id: string
  /** Id da atividade predecessora. */
  source: string
  /** Id da atividade sucessora. */
  target: string
}

export interface LinkTargetBox {
  id: string
  /** Posição inicial da barra. */
  x: number
  /** Largura da barra. */
  width: number
  /** Posição vertical da linha. */
  y: number
  /** Altura da linha. */
  height: number
}

/**
 * Atividade sob o cursor quando se solta um elo de dependência.
 *
 * A tolerância existe porque a barra pode ter poucos dias de duração: exigir
 * o pixel exato da barra inviabilizaria a criação de dependências entre
 * atividades curtas. Procura a linha mais próxima na vertical e aceita o
 * dropped perto da barra na horizontal.
 */
export function findLinkTarget(
  boxes: ReadonlyArray<LinkTargetBox>,
  x: number,
  y: number,
  options: { horizontal?: number; vertical?: number } = {},
): string | null {
  const horizontalTolerance = options.horizontal ?? 56
  const verticalTolerance = options.vertical ?? 14

  let best: LinkTargetBox | null = null
  let bestDistance = Number.POSITIVE_INFINITY
  for (const box of boxes) {
    const top = box.y
    const bottom = box.y + box.height
    const distance = y < top ? top - y : y > bottom ? y - bottom : 0
    if (distance < bestDistance) {
      bestDistance = distance
      best = box
    }
  }
  if (!best || bestDistance > verticalTolerance) return null
  if (x < best.x - horizontalTolerance || x > best.x + best.width + horizontalTolerance) return null
  return best.id
}

/**
 * Dependências que podem ser desenhadas: apenas as que ligam duas atividades
 * presentes nas linhas do quadro.
 */
export function buildVisibleLinks(
  dependencies: { id: string; predecessor_id: string; successor_id: string }[],
  rows: TimelineRow[],
): VisibleLink[] {
  const visible = new Set(rows.map((row) => row.id))
  const links: VisibleLink[] = []
  for (const dep of dependencies) {
    if (!visible.has(dep.predecessor_id) || !visible.has(dep.successor_id)) continue
    links.push({ id: dep.id, source: dep.predecessor_id, target: dep.successor_id })
  }
  return links
}
