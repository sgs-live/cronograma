import type { DependencyRow, TaskRow } from '@/types/domain'
import { computeEffectiveProgress, computeEffectiveRanges, type TaskRange } from '@/domain/tasks'
import { buildDependencyChain, type ChainRole } from '@/domain/dependencies'
import { splitNames } from '@/domain/labels'
import { NEUTRAL_TASK_COLOR } from '@/domain/colors'

/**
 * Linha do tempo do cronograma.
 *
 * O quadro tem uma única visualização, no formato do desenho de referência:
 * uma coluna de atividades à esquerda e, à direita, a linha do tempo em
 * meses, cada um dividedo nas semanas de calendário que o atravessam. Cada
 * tarefa ocupa uma linha com
 * sua barra e o nome do responsável; as subtarefas vêm abaixo, com barras
 * mais claras e os elos de dependência entre elas.
 */

export type TimelineKind = 'task' | 'subtask'

export interface TimelineRow {
  /** Id da atividade. */
  id: string
  /**
   * Número exibido da atividade (0 = a linha é um agrupamento e não recebe
   * número: só as atividades reais, as subtarefas, são numeradas).
   */
  number: number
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
  /** Etiquetas exibidas sobre a barra da tarefa (os setores). */
  labels: string[]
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
 * Opções das linhas da linha do tempo.
 */
export interface TimelineRowsOptions {
  /**
   * Profundidade até onde a linha ainda é "tarefa" (barra alta e cor própria).
   * A partir daí a linha vira "subtarefa" (barra fina, tom claro da linha
   * de cima).
   *
   * No cronograma específico vale 0: a tarefa abre a linha e a subtarefa vem
   * abaixo. Na composição vale 1: o cronograma é a linha de fora, a
   * atividade é a linha de tarefa e a subtarefa dela vem abaixo.
   */
  taskDepth?: number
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
  visibleIds?: ReadonlySet<string>,
  options: TimelineRowsOptions = {},
): TimelineRow[] {
  const taskDepth = options.taskDepth ?? 0
  const ranges = computeEffectiveRanges(tasks)
  // Números das atividades reais (os agrupamentos ficam sem número).
  const numbers = buildActivityNumbers(tasks)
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

  const rows: TimelineRow[] = []

  // Sem filtro, todas as atividades passam. Com filtro, so as marcadas
  // viram linha: uma atividade cujo pai ficou de fora sobe de nivel para
  // continuar visivel (o pai Some, a filha permanece).
  const isVisible = (id: string): boolean => !visibleIds || visibleIds.has(id)

  const visibleChildrenOf = (id: string): TaskRow[] => {
    const children = childrenOf.get(id) ?? []
    if (!visibleIds) return children
    return children.filter((child) => visibleIds.has(child.id))
  }

  // As atividades de raiz: as que nao tem pai e as que ficaram sem pai
  // visivel por causa do filtro.
  const roots: TaskRow[] = []
  for (const task of tasks) {
    if (!isVisible(task.id)) continue
    const parentKey = task.parent_id && byId.has(task.parent_id) ? task.parent_id : null
    if (parentKey === null || !isVisible(parentKey)) roots.push(task)
  }
  roots.sort((a, b) => a.position - b.position || a.created_at.localeCompare(b.created_at))

  const visit = (task: TaskRow, depth: number, parentColor: string) => {
    const range = ranges.get(task.id)
    // Até a profundidade de tarefa, a linha tem cor própria e barra alta;
    // abaixo dela, herda o tom claro da linha de cima.
    const isTask = depth <= taskDepth
    const color = isTask ? baseTaskColor(task) : lightenColor(parentColor)
    rows.push({
      id: task.id,
      number: numbers.get(task.id) ?? 0,
      kind: isTask ? 'task' : 'subtask',
      task,
      depth,
      title: task.name,
      color,
      groupColor: isTask ? color : parentColor,
      // Sobre a barra da tarefa ficam os setores, um por etiqueta.
      labels: isTask ? splitNames(task.sector_name) : [],
      start: range?.start ?? task.start_date,
      end: range?.end ?? task.end_date,
      progress: progresses.get(task.id) ?? task.progress,
      hasChildren: visibleChildrenOf(task.id).length > 0,
      height: isTask ? TASK_ROW_HEIGHT : SUBTASK_ROW_HEIGHT,
      units: isTask ? 2 : 1,
    })
    if (collapsedIds.has(task.id)) return
    for (const child of visibleChildrenOf(task.id)) {
      visit(child, depth + 1, color)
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
 * referência, onde cada mês traz as semanas de calendário que o atravessam.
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

/* ------------------------------------------------------------------ *
 * Janelas de visualização: a linha do tempo, um mês, uma semana
 * ------------------------------------------------------------------ */

/**
 * Nível da visualização.
 *
 * - `months`: a linha do tempo inteira, como sempre;
 * - `month`: um mês ocupando o canvas inteiro;
 * - `week`: uma semana de calendário (domingo a sábado) ocupando o canvas.
 */
export type TimelineLevel = 'months' | 'month' | 'week'

/** A janela exibida: o nível e a chave do mês ou da semana. */
export interface TimelineWindow {
  level: TimelineLevel
  /** O mês ('AAAA-MM') ou o domingo da semana ('AAAA-MM-DD'). */
  key: string | null
}

/**
 * A câmera: como a linha do tempo-base é projetada no canvas.
 *
 * A base é a escala dos meses (a mesma de sempre). A câmera guarda o pedaço
 * da base que vai para o x = 0 do conteúdo, o fator de escala e o recorte —
 * as barras são cortadas nas bordas da janela.
 */
export interface TimelineCamera {
  /** Posição da base que vai para o x = 0 do conteúdo. */
  xf: number
  /** Fator de escala (base → conteúdo). */
  k: number
  /** Recorte da base: as barras são cortadas aqui. */
  clipStart: number
  clipEnd: number
}

/** Um rótulo do cabeçalho: um mês, uma semana ou um dia. */
export interface TimelineSlot {
  kind: 'month' | 'week' | 'day'
  /** Linha do cabeçalho: 0 = o contexto, 1 = as grades. */
  row: 0 | 1
  key: string
  label: string
  /** Texto da dica (a data completa). */
  detail: string
  startISO: string
  endISO: string
  /** O mês da semana (quando o rótulo é uma semana de calendário do mês). */
  monthKey?: string
  /** O índice da semana dentro do mês (0 = a primeira que o atravessa). */
  weekIndex?: number
  /** É o primeiro rótulo do grupo (o primeiro dia do mês ou da semana). */
  firstInGroup: boolean
  /** Posição e largura na base. */
  baseX: number
  baseWidth: number
  /** Posição e largura no conteúdo (após a câmera). */
  x: number
  width: number
}

/** Os dias da semana, de domingo a sábado. */
const WEEKDAY_LABELS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']

/** Os dias da semana por extenso (a dica do rótulo). */
const WEEKDAY_NAMES = [
  'domingo',
  'segunda-feira',
  'terça-feira',
  'quarta-feira',
  'quinta-feira',
  'sexta-feira',
  'sábado',
]

/** Data ISO a partir do ano, do mês e do dia. */
function isoDay(year: number, month: number, day: number): string {
  return year + '-' + String(month).padStart(2, '0') + '-' + String(day).padStart(2, '0')
}

/** Data curta (dd/mm) para as dicas. */
function shortDateBR(iso: string): string {
  return iso.slice(8, 10) + '/' + iso.slice(5, 7)
}

/** O dia da semana (0 = domingo). */
export function dayOfWeek(iso: string): number {
  return new Date(dayIndex(iso) * 86400000).getUTCDay()
}

/**
 * A semana de calendário (domingo a sábado) que contém a data.
 *
 * A semana do calendário começa no domingo: é ela que divide o mês em
 * colunas e é ela que a visão por dia abre.
 */
export function calendarWeekOf(iso: string): { startISO: string; endISO: string } {
  const index = dayIndex(iso)
  const sunday = index - dayOfWeek(iso)
  return { startISO: dateFromDayIndex(sunday), endISO: dateFromDayIndex(sunday + 6) }
}

/** A semana de calendário que começa no domingo indicado. */
export function calendarWeekFromSunday(sundayISO: string): { startISO: string; endISO: string } {
  const index = dayIndex(sundayISO)
  return { startISO: dateFromDayIndex(index), endISO: dateFromDayIndex(index + 6) }
}

/** Uma semana de calendário que atravessa um mês. */
export interface CalendarWeek {
  /** O índice da semana dentro do mês (0 = a primeira que o atravessa). */
  index: number
  /** O domingo da semana (AAAA-MM-DD). */
  startISO: string
  /** O sábado da semana (AAAA-MM-DD). */
  endISO: string
  /** O primeiro dia da semana dentro do mês. */
  firstDay: number
  /** O último dia da semana dentro do mês. */
  lastDay: number
}

/**
 * As semanas de calendário que atravessam um mês.
 *
 * Um mês tem de 4 a 6 semanas: a primeira começa no domingo anterior ao
 * dia 1 (e traz só os dias que sobram dentro do mês) e a última termina no
 * sábado seguinte ao último dia. As colunas do mês são essas semanas: cada
 * dia do mês cai em exatamente uma delas, e a semana que a coluna abre é
 * a mesma semana que a coluna mostra.
 */
export function calendarWeeksOfMonth(year: number, month: number): CalendarWeek[] {
  const days = daysInMonth(year, month)
  const monthStart = dayIndex(isoDay(year, month, 1))
  const monthEnd = monthStart + days - 1
  const weeks: CalendarWeek[] = []
  let start = monthStart - dayOfWeek(isoDay(year, month, 1))
  let index = 0
  while (start <= monthEnd) {
    const end = start + 6
    weeks.push({
      index,
      startISO: dateFromDayIndex(start),
      endISO: dateFromDayIndex(end),
      firstDay: Math.max(start, monthStart) - monthStart + 1,
      lastDay: Math.min(end, monthEnd) - monthStart + 1,
    })
    start = end + 1
    index += 1
  }
  return weeks
}

/**
 * A janela da semana de calendário que abre a coluna do mês.
 *
 * A coluna é a parte da semana que está dentro do mês; a semana aberta é a
 * semana completa (domingo a sábado) — a mesma que a visão por dia mostra.
 */
export function weekWindowForColumn(month: TimelineMonth, index: number): TimelineWindow {
  const week = calendarWeeksOfMonth(month.year, month.month)[index]
  if (!week) return { level: 'week', key: null }
  return { level: 'week', key: week.startISO }
}

/**
 * Posição na base (px) de uma data, mesmo fora dos meses da escala.
 *
 * A extrapolação continua a.mapping de dias para pixels além do primeiro e
 * do último mês: é o que permite abrir a semana que começa no mês anterior.
 */
export function xOfDateExtended(scale: TimelineScale, iso: string): number {
  const index = dayIndex(iso)
  const first = scale.months[0]
  const last = scale.months[scale.months.length - 1]
  if (!first) return 0
  const firstIndex = dayIndex(first.startISO)
  if (index < firstIndex) {
    return first.x - ((firstIndex - index) / first.days) * first.width
  }
  if (last) {
    const lastIndex = dayIndex(last.endISO)
    if (index > lastIndex) {
      return last.x + last.width + ((index - lastIndex) / last.days) * last.width
    }
  }
  return xOfDate(scale, iso)
}

/** A janela (mês ou semana) como intervalo de datas. */
export function windowRange(
  scale: TimelineScale,
  window: TimelineWindow,
): { startISO: string; endISO: string } | null {
  const key = window.key
  if (!key) return null
  if (window.level === 'month') {
    const month = scale.months.find((item) => item.key === key)
    if (!month) return null
    return { startISO: month.startISO, endISO: month.endISO }
  }
  if (window.level === 'week') {
    return calendarWeekFromSunday(key)
  }
  return null
}

/**
 * A câmera da janela: como a base é projetada no canvas.
 *
 * Na janela de meses, a câmera é a identidade (a linha do tempo rola como
 * sempre). Na janela de um mês ou de uma semana, a janela ocupa a largura
 * útil do canvas e as barras são cortadas nas bordas dela.
 */
export function timelineCamera(
  scale: TimelineScale,
  window: TimelineWindow,
  availableWidth: number,
): TimelineCamera {
  const usable = Math.max(1, availableWidth - TIMELINE_RIGHT_PADDING)
  const whole: TimelineCamera = { xf: 0, k: 1, clipStart: 0, clipEnd: scale.width }
  if (window.level === 'months' || !window.key) return whole
  if (window.level === 'month') {
    const month = scale.months.find((item) => item.key === window.key)
    if (!month || month.width <= 0) return whole
    return {
      xf: month.x,
      k: usable / month.width,
      clipStart: month.x,
      clipEnd: month.x + month.width,
    }
  }
  const range = windowRange(scale, window)
  if (!range) return whole
  const start = xOfDateExtended(scale, range.startISO)
  const end = xOfDateExtended(scale, dateFromDayIndex(dayIndex(range.endISO) + 1))
  const width = Math.max(1, end - start)
  return { xf: start, k: usable / width, clipStart: start, clipEnd: end }
}

/** A câmera no meio do caminho entre duas janelas. */
export function cameraBetween(
  from: TimelineCamera,
  to: TimelineCamera,
  progress: number,
): TimelineCamera {
  const p = Math.min(1, Math.max(0, progress))
  const mix = (a: number, b: number): number => a + (b - a) * p
  return {
    xf: mix(from.xf, to.xf),
    k: mix(from.k, to.k),
    clipStart: mix(from.clipStart, to.clipStart),
    clipEnd: mix(from.clipEnd, to.clipEnd),
  }
}

/** A posição de uma data no conteúdo, já cortada nas bordas da janela. */
export function xInCamera(scale: TimelineScale, camera: TimelineCamera, iso: string): number {
  const base = xOfDateExtended(scale, iso)
  const clipped = Math.min(Math.max(base, camera.clipStart), camera.clipEnd)
  return (clipped - camera.xf) * camera.k
}

/**
 * A posição de uma data no conteúdo, sem o recorte da janela.
 *
 * A barra é desenhada cortada nas bordas da janela, mas as etiquetas de
 * setor são ancoradas na barra inteira: assim a etiqueta aponta para a
 * mesma data em qualquer visão.
 */
export function xInCameraRaw(scale: TimelineScale, camera: TimelineCamera, iso: string): number {
  return (xOfDateExtended(scale, iso) - camera.xf) * camera.k
}

/**
 * As atividades que se enquadram na janela.
 *
 * A atividade entra quando o seu período efetivo (o próprio unido ao dos
 * descendentes) atravessa a janela. As que começam antes ou terminam depois
 * continuam visíveis: o desenho é que é cortado na borda.
 */
export function rowsInWindow(
  scale: TimelineScale,
  rows: TimelineRow[],
  window: TimelineWindow,
): string[] {
  if (window.level === 'months' || !window.key) return rows.map((row) => row.id)
  const range = windowRange(scale, window)
  if (!range) return rows.map((row) => row.id)
  const start = dayIndex(range.startISO)
  const end = dayIndex(range.endISO)
  return rows
    .filter(
      (row) =>
        row.start && row.end && dayIndex(row.start) <= end && dayIndex(row.end) >= start,
    )
    .map((row) => row.id)
}

/** O rótulo de um mês no cabeçalho. */
function monthSlot(
  month: TimelineMonth,
  camera: TimelineCamera,
  label: string,
  detail: string,
): TimelineSlot {
  return {
    kind: 'month',
    row: 0,
    key: month.key,
    label,
    detail,
    firstInGroup: false,
    startISO: month.startISO,
    endISO: month.endISO,
    baseX: month.x,
    baseWidth: month.width,
    x: (month.x - camera.xf) * camera.k,
    width: month.width * camera.k,
  }
}

/**
 * O rótulo de uma semana de calendário dentro de um mês.
 *
 * A coluna mostra só a parte da semana que está dentro do mês — a primeira
 * e a última podem ser metade da semana — e o desenho sai das datas: a
 * divisória cai no dia exato, e não numa fração da largura do mês.
 */
function weekSlot(
  scale: TimelineScale,
  month: TimelineMonth,
  week: CalendarWeek,
  camera: TimelineCamera,
): TimelineSlot {
  const startISO = isoDay(month.year, month.month, week.firstDay)
  const endISO = isoDay(month.year, month.month, week.lastDay)
  const baseX = xOfDateExtended(scale, startISO)
  const endX = Math.min(
    xOfDateExtended(scale, dateFromDayIndex(dayIndex(endISO) + 1)),
    month.x + month.width,
  )
  const baseWidth = Math.max(1, endX - baseX)
  return {
    kind: 'week',
    row: 1,
    key: month.key + '-W' + (week.index + 1),
    label: 'W' + (week.index + 1),
    detail: shortDateBR(week.startISO) + ' – ' + shortDateBR(week.endISO),
    startISO,
    endISO,
    monthKey: month.key,
    weekIndex: week.index,
    firstInGroup: week.index === 0,
    baseX,
    baseWidth,
    x: (baseX - camera.xf) * camera.k,
    width: baseWidth * camera.k,
  }
}

/** O rótulo de um dia da semana de calendário. */
function daySlot(scale: TimelineScale, iso: string, camera: TimelineCamera): TimelineSlot {
  const day = Number(iso.slice(8, 10))
  const weekday = dayOfWeek(iso)
  const index = dayIndex(iso)
  const baseX = xOfDateExtended(scale, iso)
  const baseWidth = xOfDateExtended(scale, dateFromDayIndex(index + 1)) - baseX
  return {
    kind: 'day',
    row: 1,
    key: iso,
    label: WEEKDAY_LABELS[weekday] + ' ' + day,
    detail: WEEKDAY_NAMES[weekday] + ', ' + shortDateBR(iso),
    startISO: iso,
    endISO: iso,
    firstInGroup: false,
    baseX,
    baseWidth,
    x: (baseX - camera.xf) * camera.k,
    width: baseWidth * camera.k,
  }
}

/**
 * Os rótulos do cabeçalho na janela atual.
 *
 * A linha de cima é o contexto (o mês, ou a semana) e a de baixo são as
 * grades: as semanas do mês ou os sete dias da semana.
 */
export function buildTimelineSlots(
  scale: TimelineScale,
  camera: TimelineCamera,
  window: TimelineWindow,
): TimelineSlot[] {
  const slots: TimelineSlot[] = []
  if (window.level === 'months' || !window.key) {
    for (const month of scale.months) {
      slots.push(monthSlot(month, camera, month.label, String(month.year)))
      for (const week of calendarWeeksOfMonth(month.year, month.month)) {
        slots.push(weekSlot(scale, month, week, camera))
      }
    }
    return slots
  }
  if (window.level === 'month') {
    const month = scale.months.find((item) => item.key === window.key)
    if (!month) return slots
    slots.push(
      monthSlot(month, camera, month.label + ' ' + month.year, month.label + ' de ' + month.year),
    )
    for (const week of calendarWeeksOfMonth(month.year, month.month)) {
      slots.push(weekSlot(scale, month, week, camera))
    }
    return slots
  }
  const range = windowRange(scale, window)
  if (!range) return slots
  const startX = xOfDateExtended(scale, range.startISO)
  const endX = xOfDateExtended(scale, dateFromDayIndex(dayIndex(range.endISO) + 1))
  slots.push({
    kind: 'week',
    row: 0,
    key: 'semana-' + range.startISO,
    label: shortDateBR(range.startISO) + ' – ' + shortDateBR(range.endISO),
    firstInGroup: false,
    detail:
      'Semana de ' + shortDateBR(range.startISO) + ' a ' + shortDateBR(range.endISO),
    startISO: range.startISO,
    endISO: range.endISO,
    baseX: startX,
    baseWidth: endX - startX,
    x: (startX - camera.xf) * camera.k,
    width: (endX - startX) * camera.k,
  })
  for (let offset = 0; offset < 7; offset += 1) {
    const slot = daySlot(scale, dateFromDayIndex(dayIndex(range.startISO) + offset), camera)
    slot.firstInGroup = offset === 0
    slots.push(slot)
  }
  return slots
}

/**
 * Número exibido de cada atividade.
 *
 * Só as atividades reais recebem número: as que não têm subtarefas. Os
 * agrupamentos (tarefas com subtarefas) são pulados, porque são apenas
 * agrupamento.
 *
 * A ordem é a da árvore (pais antes dos filhos), então o número identifica
 * a atividade e não muda quando um grupo é recolhido. Ele acompanha a
 * reordenação das atividades e nunca é gravado no banco.
 */
export function buildActivityNumbers(tasks: TaskRow[]): Map<string, number> {
  const byId = new Map(tasks.map((task) => [task.id, task]))
  const childrenOf = new Map<string | null, TaskRow[]>()
  for (const task of tasks) {
    const parentKey = task.parent_id && byId.has(task.parent_id) ? task.parent_id : null
    const list = childrenOf.get(parentKey)
    if (list) list.push(task)
    else childrenOf.set(parentKey, [task])
  }
  for (const list of childrenOf.values()) {
    // A ordem é a POSIÇÃO das irmãs (a criação só desempata): o número
    // exibido acompanha a posição, não a ordem em que foram criadas.
    list.sort((a, b) => a.position - b.position || a.created_at.localeCompare(b.created_at))
  }

  const numbers = new Map<string, number>()
  let counter = 0
  const visit = (task: TaskRow) => {
    const children = childrenOf.get(task.id) ?? []
    if (children.length === 0) {
      counter += 1
      numbers.set(task.id, counter)
      return
    }
    for (const child of children) visit(child)
  }
  for (const root of childrenOf.get(null) ?? []) visit(root)
  return numbers
}

/**
 * Linha do quadro que representa cada atividade.
 *
 * Uma subtarefa de um grupo recolhido não tem linha própria: ela é
 * representada pela barra resumo do grupo. É esse mapa que faz a linha de
 * dependência sair (ou chegar) na barra do resumo.
 */
export function buildVisibleRepresentatives(
  tasks: TaskRow[],
  collapsedIds: ReadonlySet<string>,
): Map<string, string> {
  const byId = new Map(tasks.map((task) => [task.id, task]))
  const representatives = new Map<string, string>()

  for (const task of tasks) {
    let current = task
    let representative = task.id
    const guard = new Set<string>()
    while (current.parent_id && byId.has(current.parent_id) && !guard.has(current.id)) {
      guard.add(current.id)
      const parent = byId.get(current.parent_id) as TaskRow
      // O pai está recolhido: ele é a linha visível do grupo inteiro.
      if (collapsedIds.has(parent.id)) {
        representative = parent.id
        break
      }
      current = parent
    }
    representatives.set(task.id, representative)
  }

  return representatives
}

/** Um vínculo de dependência, com o papel que ele tem na cadeia exibida. */
export interface DependencyLinkView {
  /** Id do vínculo (o mesmo do banco). */
  id: string
  /** Id real da predecessora (pode estar escondida dentro de um grupo). */
  predecessorId: string
  /** Id real da sucessora (pode estar escondida dentro de um grupo). */
  successorId: string
  /** Linha do quadro que representa a predecessora. */
  source: string
  /** Linha do quadro que representa a sucessora. */
  target: string
  /** Papel do vínculo na cadeia. */
  role: ChainRole
  /** A sucessora começa antes da predecessora (linha tracejada). */
  conflict: boolean
}

/** O que o quadro precisa saber sobre as dependências em cada momento. */
export interface DependencyView {
  /** Vínculos com as duas pontas visíveis no quadro. */
  links: DependencyLinkView[]
  /** Papel de cada linha do quadro. */
  roles: Map<string, ChainRole>
  /** Há cadeia em exibição (seleção com predecessoras ou sucessoras). */
  chainActive: boolean
}

/**
 * Monta a visão das dependências do quadro: os vínculos visíveis, o papel de
 * cada linha e de cada vínculo na cadeia, e os conflitos de datas.
 *
 * As pontas são resolvidas pela linha que representa a atividade: com o
 * grupo recolhido, a linha nasce (ou chega) na barra resumo.
 */
export function buildDependencyView(
  dependencies: DependencyRow[],
  rows: TimelineRow[],
  representatives: Map<string, string>,
  ranges: Map<string, TaskRange>,
  selectedId: string | null,
): DependencyView {
  const visibleRows = new Set(rows.map((row) => row.id))
  const rowOf = (taskId: string): string | null => {
    const representative = representatives.get(taskId) ?? taskId
    return visibleRows.has(representative) ? representative : null
  }

  const chain = selectedId
    ? buildDependencyChain(dependencies, selectedId)
    : { before: new Set<string>(), after: new Set<string>() }

  const selectedRow = selectedId ? rowOf(selectedId) : null
  const beforeRows = new Set<string>()
  const afterRows = new Set<string>()
  for (const id of chain.before) {
    const row = rowOf(id)
    if (row) beforeRows.add(row)
  }
  for (const id of chain.after) {
    const row = rowOf(id)
    if (row) afterRows.add(row)
  }

  const roles = new Map<string, ChainRole>()
  for (const row of rows) {
    let role: ChainRole = 'neutral'
    if (selectedRow && row.id === selectedRow) role = 'selected'
    else if (beforeRows.has(row.id)) role = 'before'
    else if (afterRows.has(row.id)) role = 'after'
    roles.set(row.id, role)
  }

  const links: DependencyLinkView[] = []
  for (const dep of dependencies) {
    const source = rowOf(dep.predecessor_id)
    const target = rowOf(dep.successor_id)
    if (!source || !target) continue
    let role: ChainRole = 'neutral'
    if (selectedRow && (target === selectedRow || beforeRows.has(target))) role = 'before'
    else if (selectedRow && (source === selectedRow || afterRows.has(source))) role = 'after'
    const predecessorStart = ranges.get(dep.predecessor_id)?.start ?? null
    const successorStart = ranges.get(dep.successor_id)?.start ?? null
    const conflict = Boolean(predecessorStart && successorStart && successorStart < predecessorStart)
    links.push({
      id: dep.id,
      predecessorId: dep.predecessor_id,
      successorId: dep.successor_id,
      source,
      target,
      role,
      conflict,
    })
  }

  const chainActive = Boolean(selectedRow) && (beforeRows.size > 0 || afterRows.size > 0)
  return { links, roles, chainActive }
}

/** Retângulo de uma barra (chip) que os elos precisam contornar. */
export interface DependencyRouteBar {
  /** Id da linha que contém a barra. */
  rowId: string
  /** Faixa da linha no desenho (em px do SVG). */
  x: number
  y: number
  width: number
  height: number
  /** Altura do chip dentro da faixa (tarefa ou subtarefa). */
  barHeight: number
}

/** Um vínculo a rotear: a barra da predecessora e a da sucessora. */
export interface DependencyRouteRequest {
  /** Id do vínculo (o mesmo do banco). */
  id: string
  source: DependencyRouteBar
  target: DependencyRouteBar
}

/** Traçado final de um vínculo de dependência. */
export interface DependencyPath {
  /**
   * Caminho SVG com segmentos retos. Quando há ponte, o caminho é dividido em
   * subcaminhos (\`M ... L ... M ... L ...\`) para abrir o vão sobre o elo que passa.
   */
  d: string
  /** O traçado tem mais de duas dobras (não é a rota em Z simples). */
  wraps: boolean
  /** Ponto estável sobre a linha, usado pelo aviso de conflito. */
  marker: { x: number; y: number }
  /** Pontos onde o elo cruza outro em ponte (o vão já está aberto em \`d\`). */
  bridges: Array<{ x: number; y: number }>
}

export interface DependencyRouterOptions {
  /** Folga horizontal extra nas laterais dos chips (padrão 12 px). */
  gap?: number
  /**
   * Distância mínima entre a dobra e a porta lateral (esquerda/direita). É o
   * espaço necessário para a seta: ~8 px de seta + folga da dobra + espessura.
   * Padrão 16 px. Não altera as portas de topo/base.
   */
  minApproach?: number
  /** Halo mínimo em volta de cada chip (padrão 4 px). */
  clearance?: number
  /** Distância entre trilhos paralelos (padrão 6 px). */
  laneGap?: number
  /** Custo, em px equivalentes, de cada dobra (padrão 24). */
  bendPenalty?: number
  /** Custo, em px equivalentes, de cada travessia em ponte (padrão 180). */
  crossingPenalty?: number
  /** Limites da área de roteamento (em px do SVG). */
  bounds?: { left: number; top: number; right: number; bottom: number }
  /**
   * Todas as barras visíveis do quadro, inclusive as que não têm elo. Elas são
   * obstáculos para qualquer rota; as pontas dos próprios elos são incluídas
   * automaticamente.
   */
  obstacles?: DependencyRouteBar[]
}

const ROUTE_DEFAULT_GAP = 12
const ROUTE_DEFAULT_MIN_APPROACH = 16
const ROUTE_DEFAULT_CLEARANCE = 4
const ROUTE_DEFAULT_LANE_GAP = 6
const ROUTE_DEFAULT_BEND_PENALTY = 24
const ROUTE_DEFAULT_CROSSING_PENALTY = 180
/** Custo do ultimo recurso: o elo desenhado sem trilho livre. */
const ROUTE_FALLBACK_PENALTY = 400
const ROUTE_BRIDGE_GAP = 6
const ROUTE_PORT_STEP = 3
/** Peso do A*: acima de 1 encontra a rota livre muito mais rápido, com pouco custo extra. */
const ROUTE_HEURISTIC_WEIGHT = 1.3
const ROUTE_LANE_COUNT = 2

type PortSide = 'L' | 'R' | 'T' | 'B'
/** Eixo de chegada: 0 = horizontal, 1 = vertical, 2 = sem eixo (início). */
type RouteAxis = 0 | 1 | 2

interface RouteBar {
  rowId: string
  x0: number
  x1: number
  top: number
  bottom: number
  cx: number
  cy: number
  height: number
  radius: number
}

interface RoutePort {
  side: PortSide
  key: string
  /** Ponto na borda do chip. */
  px: number
  py: number
  /** Ponto logo fora do halo, alinhado com a porta. */
  sx: number
  sy: number
  /** Eixo do trecho porta → stub. */
  axis: 0 | 1
}

interface DirectPlan {
  xs: number[]
  sourceSide: 'B' | 'T'
  targetSide: 'T' | 'B'
}

type FamilyKind = 'r2l' | 'drop' | 'enter' | 'selfTop' | 'selfBottom' | 'selfWrap'

interface FamilyPlan {
  kind: FamilyKind
  sources: RoutePort[]
  targets: RoutePort[]
  penalty: number
}

interface LinkPlan {
  request: DependencyRouteRequest
  source: RouteBar
  target: RouteBar
  self: boolean
  direct: DirectPlan | null
  families: FamilyPlan[]
  orderKey: number
}

interface RouteCandidate {
  family: string
  fullNodes: number[]
  points: Array<[number, number]>
  crossings: number[]
  cost: number
  sourcePort: RoutePort
  targetPort: RoutePort
}

const H_LEFT = 2
const H_RIGHT = 1
const V_UP = 8
const V_DOWN = 4

function r2(value: number): number {
  return Math.round(value * 100) / 100
}

/** Interseção de um segmento com o interior de um retângulo (Liang–Barsky). */
function segmentInsideRect(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  left: number,
  top: number,
  right: number,
  bottom: number,
): boolean {
  if (right <= left || bottom <= top) return false
  const dx = bx - ax
  const dy = by - ay
  let t0 = 0
  let t1 = 1
  const axes: Array<[number, number, number, number]> = [
    [ax, dx, left, right],
    [ay, dy, top, bottom],
  ]
  for (const [origin, delta, low, high] of axes) {
    if (Math.abs(delta) < 1e-9) {
      if (origin <= low || origin >= high) return false
      continue
    }
    let a = (low - origin) / delta
    let b = (high - origin) / delta
    if (a > b) {
      const temp = a
      a = b
      b = temp
    }
    t0 = Math.max(t0, a)
    t1 = Math.min(t1, b)
    if (t0 >= t1 - 1e-9) return false
  }
  return true
}

function simplifyRoute(points: Array<[number, number]>): Array<[number, number]> {
  const out: Array<[number, number]> = []
  for (const point of points) {
    if (out.length > 0) {
      const last = out[out.length - 1]
      if (Math.abs(last[0] - point[0]) < 1e-6 && Math.abs(last[1] - point[1]) < 1e-6) continue
    }
    while (out.length >= 2) {
      const a = out[out.length - 2]
      const b = out[out.length - 1]
      const cross = (b[0] - a[0]) * (point[1] - b[1]) - (b[1] - a[1]) * (point[0] - b[0])
      if (Math.abs(cross) < 1e-6) out.pop()
      else break
    }
    out.push(point)
  }
  return out
}

function routePathD(points: Array<[number, number]>): string {
  return points.map((point, index) => (index === 0 ? 'M ' : 'L ') + r2(point[0]) + ' ' + r2(point[1])).join(' ')
}

function polylineLength(points: Array<[number, number]>): number {
  let total = 0
  for (let index = 1; index < points.length; index += 1) {
    total += Math.abs(points[index][0] - points[index - 1][0]) + Math.abs(points[index][1] - points[index - 1][1])
  }
  return total
}

function pointAtDistance(points: Array<[number, number]>, distance: number): [number, number] {
  let remaining = Math.max(0, distance)
  for (let index = 1; index < points.length; index += 1) {
    const a = points[index - 1]
    const b = points[index]
    const length = Math.abs(b[0] - a[0]) + Math.abs(b[1] - a[1])
    if (remaining <= length || index === points.length - 1) {
      const ratio = length <= 1e-9 ? 0 : Math.min(1, remaining / length)
      return [a[0] + (b[0] - a[0]) * ratio, a[1] + (b[1] - a[1]) * ratio]
    }
    remaining -= length
  }
  return points[points.length - 1] ?? [0, 0]
}

function routeDistanceAtPoint(points: Array<[number, number]>, target: [number, number]): number | null {
  let travelled = 0
  for (let index = 1; index < points.length; index += 1) {
    const a = points[index - 1]
    const b = points[index]
    const length = Math.abs(b[0] - a[0]) + Math.abs(b[1] - a[1])
    const withinX = target[0] >= Math.min(a[0], b[0]) - 0.05 && target[0] <= Math.max(a[0], b[0]) + 0.05
    const withinY = target[1] >= Math.min(a[1], b[1]) - 0.05 && target[1] <= Math.max(a[1], b[1]) + 0.05
    if (withinX && withinY) {
      if (Math.abs(a[1] - b[1]) < 1e-6) return travelled + Math.abs(target[0] - a[0])
      if (Math.abs(a[0] - b[0]) < 1e-6) return travelled + Math.abs(target[1] - a[1])
      return travelled + Math.hypot(target[0] - a[0], target[1] - a[1])
    }
    travelled += length
  }
  return null
}

/**
 * Abre um vão de \`gap\` em torno de cada ponto de ponte, dividindo o caminho
 * em subcaminhos. Assim o elo que passa "por baixo" não encosta no outro.
 */
function cutPathAtPoints(
  points: Array<[number, number]>,
  cutPoints: Array<[number, number]>,
  gap: number,
): string {
  if (cutPoints.length === 0) return routePathD(points)
  const total = polylineLength(points)
  if (total <= 0) return routePathD(points)
  const half = gap / 2
  const intervals = cutPoints
    .map((point) => routeDistanceAtPoint(points, point))
    .filter((distance): distance is number => distance !== null)
    .map((distance) => [Math.max(0, distance - half), Math.min(total, distance + half)] as [number, number])
    .sort((a, b) => a[0] - b[0])
  if (intervals.length === 0) return routePathD(points)

  const merged: Array<[number, number]> = []
  for (const interval of intervals) {
    const last = merged[merged.length - 1]
    if (last && interval[0] <= last[1] + 1e-6) last[1] = Math.max(last[1], interval[1])
    else merged.push([interval[0], interval[1]])
  }

  const sliceBetween = (from: number, to: number): Array<[number, number]> => {
    if (to - from < 1e-6) return []
    const piece: Array<[number, number]> = [pointAtDistance(points, from)]
    let travelled = 0
    for (let index = 1; index < points.length; index += 1) {
      const a = points[index - 1]
      const b = points[index]
      const length = Math.abs(b[0] - a[0]) + Math.abs(b[1] - a[1])
      const vertexAt = travelled + length
      if (vertexAt > from + 1e-6 && vertexAt < to - 1e-6) piece.push(b)
      travelled = vertexAt
    }
    piece.push(pointAtDistance(points, to))
    return piece
  }

  const subpaths: string[] = []
  let cursor = 0
  for (const [from, to] of merged) {
    if (from > cursor + 1e-6) subpaths.push(routePathD(sliceBetween(cursor, from)))
    cursor = Math.max(cursor, to)
  }
  if (cursor < total - 1e-6) subpaths.push(routePathD(sliceBetween(cursor, total)))
  return subpaths.filter((piece) => piece.length > 0).join(' ')
}

/**
 * Roteador global dos elos de dependência (Regra A + rede de segurança).
 *
 * A regra local é a das portas adaptativas:
 * - havendo sobreposição horizontal entre predecessora e sucessora, o elo
 *   pode sair pela base/topo e entrar pelo topo/base no x mais próximo;
 * - caso contrário, prefere a rota em Z (saída à direita, entrada à esquerda)
 *   e aceita uma porta de fuga (base/topo da origem) para contornar chips.
 * Nas portas laterais, o último trecho horizontal tem uma distância mínima
 * da dobra (`minApproach`, padrão 16 px) para a seta não encostar na curva
 * nem no chip.
 *
 * O roteamento é global: cada elo é traçado numa grade ortogonal de trilhos
 * livres (fora do halo dos chips) e os elos já traçados viram ocupação, de
 * modo que o próximo elo não os cruza nem os sobrepõe. Quando nenhuma rota
 * livre existe, o elo cruza em ponte a 90° (com vão de 6 px), nunca dentro de
 * um chip e nunca em colinearidade.
 */
export function routeDependencyPaths(
  requests: DependencyRouteRequest[],
  options: DependencyRouterOptions = {},
): Map<string, DependencyPath> {
  const result = new Map<string, DependencyPath>()
  if (requests.length === 0) return result

  const clearance = Math.max(1, options.clearance ?? ROUTE_DEFAULT_CLEARANCE)
  const gap = Math.max(2, options.gap ?? ROUTE_DEFAULT_GAP)
  const minApproach = Math.max(clearance, options.minApproach ?? ROUTE_DEFAULT_MIN_APPROACH)
  const laneGap = Math.max(2, options.laneGap ?? ROUTE_DEFAULT_LANE_GAP)
  const bendPenalty = Math.max(0, options.bendPenalty ?? ROUTE_DEFAULT_BEND_PENALTY)
  const crossingPenalty = Math.max(1, options.crossingPenalty ?? ROUTE_DEFAULT_CROSSING_PENALTY)

  // ---------- barras (chips) ----------
  const barByRow = new Map<string, RouteBar>()
  const bars: RouteBar[] = []
  const barFor = (node: DependencyRouteBar): RouteBar => {
    const existing = barByRow.get(node.rowId)
    if (existing) return existing
    const width = Math.max(1, node.width)
    const height = Math.max(1, Math.min(node.barHeight, node.height))
    const cy = node.y + node.height / 2
    // Em barras mais estreitas que a altura (um dia vira uma pílula quase
    // circular), o rx do SVG é limitado à metade da largura; a altura efetiva
    // do chip também, para o topo/base ficarem no ponto real da curva.
    const radius = Math.min(height / 2, width / 2)
    const effectiveHeight = radius * 2
    const bar: RouteBar = {
      rowId: node.rowId,
      x0: node.x,
      x1: node.x + width,
      top: cy - effectiveHeight / 2,
      bottom: cy + effectiveHeight / 2,
      cx: node.x + width / 2,
      cy,
      height: effectiveHeight,
      radius,
    }
    barByRow.set(node.rowId, bar)
    bars.push(bar)
    return bar
  }
  for (const obstacle of options.obstacles ?? []) barFor(obstacle)
  for (const request of requests) {
    barFor(request.source)
    barFor(request.target)
  }

  // ---------- limites da área de roteamento ----------
  let minX = Number.POSITIVE_INFINITY
  let maxX = Number.NEGATIVE_INFINITY
  let minY = Number.POSITIVE_INFINITY
  let maxY = Number.NEGATIVE_INFINITY
  for (const bar of bars) {
    minX = Math.min(minX, bar.x0)
    maxX = Math.max(maxX, bar.x1)
    minY = Math.min(minY, bar.top)
    maxY = Math.max(maxY, bar.bottom)
  }
  const margin = Math.max(gap * 2, 24)
  const left = options.bounds?.left ?? minX - margin
  const top = options.bounds?.top ?? minY - margin
  const right = options.bounds?.right ?? maxX + margin
  const bottom = options.bounds?.bottom ?? maxY + margin

  const xsSet = new Set<number>()
  const ysSet = new Set<number>()
  const addX = (value: number): number | null => {
    const rounded = r2(value)
    if (rounded < r2(left) - 0.01 || rounded > r2(right) + 0.01) return null
    xsSet.add(rounded)
    return rounded
  }
  const addY = (value: number): number | null => {
    const rounded = r2(value)
    if (rounded < r2(top) - 0.01 || rounded > r2(bottom) + 0.01) return null
    ysSet.add(rounded)
    return rounded
  }
  const insideBounds = (x: number, y: number): boolean =>
    x >= left - 0.01 && x <= right + 0.01 && y >= top - 0.01 && y <= bottom + 0.01

  // Trilhos livres em volta de cada chip, cotovelos e limites externos.
  addX(left + 2)
  addX(left + 10)
  addX(right - 2)
  addX(right - 10)
  addY(top + 2)
  addY(top + 10)
  addY(bottom - 2)
  addY(bottom - 10)

  for (const bar of bars) {
    addX(bar.x0 - clearance)
    addX(bar.x1 + clearance)
    addX(bar.x1 + gap)
    addX(bar.x0 - gap)
    for (let lane = 1; lane < ROUTE_LANE_COUNT; lane += 1) {
      const offset = clearance + lane * laneGap
      addX(bar.x0 - offset)
      addX(bar.x1 + offset)
    }
    // Trilhos na distância mínima da seta e paralelos a ela.
    for (let lane = 0; lane <= 2; lane += 1) {
      const offset = minApproach + lane * laneGap
      addX(bar.x0 - offset)
      addX(bar.x1 + offset)
    }
    addY(bar.top - clearance)
    addY(bar.bottom + clearance)
    addY(bar.top - clearance - laneGap)
    addY(bar.bottom + clearance + laneGap)
    addY(bar.top - minApproach)
    addY(bar.bottom + minApproach)
    addY(bar.top)
    addY(bar.bottom)
    addY(bar.cy)
  }

  // Corredores horizontais: vãos livres entre linhas vizinhas.
  const barsByY = [...bars].sort((a, b) => a.cy - b.cy || a.x0 - b.x0)
  for (let index = 0; index < barsByY.length - 1; index += 1) {
    const upper = barsByY[index]
    const lower = barsByY[index + 1]
    const freeTop = upper.bottom + clearance
    const freeBottom = lower.top - clearance
    if (freeBottom - freeTop >= 1) {
      const middle = (freeTop + freeBottom) / 2
      const offset = Math.min(laneGap, (freeBottom - freeTop) / 4)
      addY(middle)
      if (offset >= 1) {
        addY(middle - offset)
        addY(middle + offset)
      }
    }
  }

  // ---------- portas ----------
  const portCache = new Map<string, RoutePort[]>()
  const segmentBlockedByOtherBar = (
    ax: number,
    ay: number,
    bx: number,
    by: number,
    ownRowId: string,
    secondIgnoredRowId?: string,
  ): boolean => {
    for (const other of bars) {
      if (other.rowId === ownRowId || other.rowId === secondIgnoredRowId) continue
      if (
        segmentInsideRect(
          ax,
          ay,
          bx,
          by,
          other.x0 - clearance,
          other.top - clearance,
          other.x1 + clearance,
          other.bottom + clearance,
        )
      ) {
        return true
      }
    }
    return false
  }
  const makePort = (
    bar: RouteBar,
    side: PortSide,
    sideX: number,
    sideY: number,
    landing = false,
  ): RoutePort | null => {
    // A folga mínima da seta vale para a porta de CHEGADA (landing): é o
    // trecho horizontal que termina na seta. A porta de saída usa apenas o
    // halo, para que uma tarefa colada na seguinte possa curvar cedo sem
    // precisar dar a volta. Nas portas de topo/base o stub fica no halo.
    const horizontalStub = landing ? minApproach : clearance
    const stubX = side === 'R' ? bar.x1 + horizontalStub : side === 'L' ? bar.x0 - horizontalStub : sideX
    const stubY = side === 'B' ? bar.bottom + clearance : side === 'T' ? bar.top - clearance : sideY
    if (!insideBounds(sideX, sideY) || !insideBounds(stubX, stubY)) return null
    if (segmentBlockedByOtherBar(sideX, sideY, stubX, stubY, bar.rowId)) return null
    const px = r2(sideX)
    const py = r2(sideY)
    const sx = r2(stubX)
    const sy = r2(stubY)
    addX(px)
    addY(py)
    addX(sx)
    addY(sy)
    return {
      side,
      key: bar.rowId + '|' + side + (landing ? '|landing' : '') + '|' + px + '|' + py,
      px,
      py,
      sx,
      sy,
      axis: side === 'L' || side === 'R' ? 0 : 1,
    }
  }
  const portsOf = (bar: RouteBar, side: PortSide, landing = false): RoutePort[] => {
    const cacheKey = bar.rowId + '|' + side + (landing ? '|landing' : '')
    const cached = portCache.get(cacheKey)
    if (cached) return cached
    const list: RoutePort[] = []
    if (side === 'L' || side === 'R') {
      const maxOffset = Math.max(0, bar.radius - 1.5)
      const offsets = [0]
      for (let step = ROUTE_PORT_STEP; step <= maxOffset + 1e-6; step += ROUTE_PORT_STEP) {
        offsets.push(-step, step)
      }
      for (const offset of offsets) {
        const inside = Math.max(0, bar.radius * bar.radius - offset * offset)
        const inset = bar.radius - Math.sqrt(inside)
        const boundaryX = side === 'R' ? bar.x1 - inset : bar.x0 + inset
        const port = makePort(bar, side, boundaryX, bar.cy + offset, landing)
        if (port) list.push(port)
      }
    } else {
      const flatLeft = bar.x0 + bar.radius
      const flatRight = bar.x1 - bar.radius
      const span = flatRight - flatLeft
      // span = 0 é uma pílula circular (um dia): o topo/base tem um único
      // ponto de tangência no centro, que continua sendo uma porta válida.
      if (span >= -1e-6) {
        const middle = (flatLeft + flatRight) / 2
        const step = Math.min(18, Math.max(4, span / 8))
        const positions = [middle]
        for (let index = 1; index <= 3; index += 1) {
          const leftPos = middle - index * step
          const rightPos = middle + index * step
          if (leftPos >= flatLeft - 1e-6) positions.push(leftPos)
          if (rightPos <= flatRight + 1e-6) positions.push(rightPos)
        }
        const boundaryY = side === 'B' ? bar.bottom : bar.top
        for (const x of positions) {
          const port = makePort(bar, side, x, boundaryY)
          if (port) list.push(port)
        }
      }
    }
    portCache.set(cacheKey, list)
    return list
  }

  /**
   * Distância vertical da borda da pílula ao centro, para um x qualquer.
   * No trecho reto vale o raio; nas pontas arredondadas segue a curva.
   * Retorna null quando x está fora da barra.
   */
  const pillVerticalOffset = (bar: RouteBar, x: number): number | null => {
    if (x < bar.x0 - 1e-6 || x > bar.x1 + 1e-6) return null
    const leftCap = bar.x0 + bar.radius
    const rightCap = bar.x1 - bar.radius
    let dx = 0
    if (x < leftCap) dx = leftCap - x
    else if (x > rightCap) dx = x - rightCap
    const inside = bar.radius * bar.radius - dx * dx
    if (inside < -1e-6) return null
    return Math.sqrt(Math.max(0, inside))
  }
  const pillBoundaryY = (bar: RouteBar, side: 'T' | 'B', x: number): number | null => {
    const offset = pillVerticalOffset(bar, x)
    if (offset === null) return null
    return side === 'B' ? bar.cy + offset : bar.cy - offset
  }

  // ---------- planos dos elos ----------
  const plans: LinkPlan[] = []
  for (let index = 0; index < requests.length; index += 1) {
    const request = requests[index]
    const source = barFor(request.source)
    const target = barFor(request.target)
    const self = source.rowId === target.rowId
    const below = target.cy > source.cy + 0.5
    let direct: DirectPlan | null = null

    if (!self) {
      // Sobreposição entre as pílulas inteiras (não só o trecho reto): uma
      // pílula circular não tem trecho reto, mas ainda pode receber um elo
      // vertical no topo/base da curva.
      const sourceSide: 'B' | 'T' = below ? 'B' : 'T'
      const targetSide: 'T' | 'B' = below ? 'T' : 'B'
      const overlapLeft = Math.max(source.x0, target.x0)
      const overlapRight = Math.min(source.x1, target.x1)
      const overlapWidth = overlapRight - overlapLeft
      if (overlapWidth > 0.01) {
        const middle = (overlapLeft + overlapRight) / 2
        const span = overlapWidth
        const clampX = (value: number): number => Math.min(overlapRight, Math.max(overlapLeft, value))
        const raw = [middle, overlapLeft + span * 0.25, overlapRight - span * 0.25, clampX(source.cx), clampX(target.cx)]
        const xs: number[] = []
        const minSourceOffset = Math.max(1.25, Math.min(2.2, source.radius * 0.55))
        const minTargetOffset = Math.max(1.25, Math.min(2.2, target.radius * 0.55))
        for (const value of raw) {
          const rounded = r2(value)
          if (xs.includes(rounded)) continue
          const sourceOffset = pillVerticalOffset(source, rounded)
          const targetOffset = pillVerticalOffset(target, rounded)
          if (sourceOffset === null || targetOffset === null) continue
          if (sourceOffset < minSourceOffset - 1e-6 || targetOffset < minTargetOffset - 1e-6) continue
          const sourceY = sourceSide === 'B' ? source.cy + sourceOffset : source.cy - sourceOffset
          const targetY = targetSide === 'B' ? target.cy + targetOffset : target.cy - targetOffset
          if (segmentBlockedByOtherBar(rounded, sourceY, rounded, targetY, source.rowId, target.rowId)) continue
          const gridX = addX(rounded)
          if (gridX === null) continue
          addY(sourceY)
          addY(targetY)
          xs.push(gridX)
        }
        if (xs.length > 0) direct = { xs: xs.slice(0, 4), sourceSide, targetSide }
      }
    }

    const families: FamilyPlan[] = []
    if (self) {
      const topPorts = portsOf(source, 'T')
      const topPairs: FamilyPlan = { kind: 'selfTop', sources: [], targets: [], penalty: 0 }
      for (let i = 0; i < Math.min(topPorts.length, 4); i += 1) {
        for (let j = 0; j < Math.min(topPorts.length, 4); j += 1) {
          if (i === j) continue
          topPairs.sources.push(topPorts[i])
          topPairs.targets.push(topPorts[j])
          if (topPairs.sources.length >= 4) break
        }
        if (topPairs.sources.length >= 4) break
      }
      if (topPairs.sources.length > 0) families.push(topPairs)
      const bottomPorts = portsOf(source, 'B')
      const bottomPairs: FamilyPlan = { kind: 'selfBottom', sources: [], targets: [], penalty: 2 }
      for (let i = 0; i < Math.min(bottomPorts.length, 4); i += 1) {
        for (let j = 0; j < Math.min(bottomPorts.length, 4); j += 1) {
          if (i === j) continue
          bottomPairs.sources.push(bottomPorts[i])
          bottomPairs.targets.push(bottomPorts[j])
          if (bottomPairs.sources.length >= 4) break
        }
        if (bottomPairs.sources.length >= 4) break
      }
      if (bottomPairs.sources.length > 0) families.push(bottomPairs)
      families.push({ kind: 'selfWrap', sources: portsOf(source, 'R'), targets: portsOf(target, 'L', true), penalty: 20 })
    } else {
      families.push({ kind: 'r2l', sources: portsOf(source, 'R'), targets: portsOf(target, 'L', true), penalty: 0 })
      const dropSide: 'B' | 'T' = below ? 'B' : 'T'
      families.push({ kind: 'drop', sources: portsOf(source, dropSide), targets: portsOf(target, 'L', true), penalty: 28 })
      const enterSide: 'T' | 'B' = below ? 'T' : 'B'
      families.push({ kind: 'enter', sources: portsOf(source, 'R'), targets: portsOf(target, enterSide), penalty: 36 })
    }

    const verticalSpan = Math.abs(target.cy - source.cy)
    const orderKey = verticalSpan * 1e6 + Math.min(source.x0, target.x0) * 1e2 + Math.max(source.x0, target.x0)
    plans.push({ request, source, target, self, direct, families, orderKey })
  }

  // ---------- grade ortogonal ----------
  const xs = [...xsSet].sort((a, b) => a - b)
  const ys = [...ysSet].sort((a, b) => a - b)
  const nx = xs.length
  const ny = ys.length
  if (nx === 0 || ny === 0) return result
  const xIndex = new Map<number, number>()
  xs.forEach((value, index) => xIndex.set(value, index))
  const yIndex = new Map<number, number>()
  ys.forEach((value, index) => yIndex.set(value, index))
  const nodeCount = nx * ny

  const lowerBound = (values: number[], target: number): number => {
    let lo = 0
    let hi = values.length
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (values[mid] < target) lo = mid + 1
      else hi = mid
    }
    return lo
  }

  const blocked = new Uint8Array(nodeCount)
  for (const bar of bars) {
    const x0 = bar.x0 - clearance
    const x1 = bar.x1 + clearance
    const y0 = bar.top - clearance
    const y1 = bar.bottom + clearance
    const ix0 = lowerBound(xs, x0 + 0.01)
    const ix1 = lowerBound(xs, x1 - 0.01) - 1
    const iy0 = lowerBound(ys, y0 + 0.01)
    const iy1 = lowerBound(ys, y1 - 0.01) - 1
    for (let iy = iy0; iy <= iy1; iy += 1) {
      const base = iy * nx
      for (let ix = ix0; ix <= ix1; ix += 1) blocked[base + ix] = 1
    }
  }

  // Stubs de porta são reservados: um elo nunca atravessa o ponto de onde
  // outro elo vai sair ou entrar. Isso mantém portas livres em quadros densos.
  const reservedStub = new Uint8Array(nodeCount)
  const stubNodeIndex = (x: number, y: number): number => {
    const ix = xIndex.get(r2(x))
    const iy = yIndex.get(r2(y))
    if (ix === undefined || iy === undefined) return -1
    return iy * nx + ix
  }
  const reservePortStub = (port: RoutePort): void => {
    const node = stubNodeIndex(port.sx, port.sy)
    if (node >= 0 && !blocked[node]) reservedStub[node] = 1
  }
  for (const list of portCache.values()) for (const port of list) reservePortStub(port)
  for (const plan of plans) {
    if (!plan.direct) continue
    for (const x of plan.direct.xs) {
      const srcBoundary = plan.direct.sourceSide === 'B' ? plan.source.bottom + clearance : plan.source.top - clearance
      const tgtBoundary = plan.direct.targetSide === 'B' ? plan.target.bottom + clearance : plan.target.top - clearance
      const srcNode = stubNodeIndex(x, srcBoundary)
      const tgtNode = stubNodeIndex(x, tgtBoundary)
      if (srcNode >= 0 && !blocked[srcNode]) reservedStub[srcNode] = 1
      if (tgtNode >= 0 && !blocked[tgtNode]) reservedStub[tgtNode] = 1
    }
  }

  const usedNode = new Uint8Array(nodeCount)
  const usedMask = new Uint8Array(nodeCount)
  const usedH = new Uint8Array(nodeCount)
  const usedV = new Uint8Array(nodeCount)
  const usedPorts = new Set<string>()

  const nodeAt = (x: number, y: number): number => {
    const ix = xIndex.get(r2(x))
    const iy = yIndex.get(r2(y))
    if (ix === undefined || iy === undefined) return -1
    return iy * nx + ix
  }
  const nodeX = (node: number): number => xs[node % nx]
  const nodeY = (node: number): number => ys[Math.floor(node / nx)]
  const pointOfNode = (node: number): [number, number] => [nodeX(node), nodeY(node)]

  const gridNodesBetween = (ax: number, ay: number, bx: number, by: number): number[] => {
    const ix1 = xIndex.get(r2(ax))
    const iy1 = yIndex.get(r2(ay))
    const ix2 = xIndex.get(r2(bx))
    const iy2 = yIndex.get(r2(by))
    if (ix1 === undefined || iy1 === undefined || ix2 === undefined || iy2 === undefined) return []
    const list: number[] = []
    if (iy1 === iy2) {
      const step = ix2 >= ix1 ? 1 : -1
      for (let ix = ix1; ; ix += step) {
        list.push(iy1 * nx + ix)
        if (ix === ix2) break
      }
    } else if (ix1 === ix2) {
      const step = iy2 >= iy1 ? 1 : -1
      for (let iy = iy1; ; iy += step) {
        list.push(iy * nx + ix1)
        if (iy === iy2) break
      }
    }
    return list
  }

  const markEdge = (a: number, b: number): void => {
    if (b === a + 1) {
      usedH[a] = 1
      usedMask[a] |= H_RIGHT
      usedMask[b] |= H_LEFT
    } else if (b === a - 1) {
      usedH[b] = 1
      usedMask[a] |= H_LEFT
      usedMask[b] |= H_RIGHT
    } else if (b === a + nx) {
      usedV[a] = 1
      usedMask[a] |= V_DOWN
      usedMask[b] |= V_UP
    } else if (b === a - nx) {
      usedV[b] = 1
      usedMask[a] |= V_UP
      usedMask[b] |= V_DOWN
    }
  }
  const markFullNodes = (nodes: number[]): void => {
    for (let index = 0; index < nodes.length; index += 1) {
      usedNode[nodes[index]] = 1
      if (index > 0) markEdge(nodes[index - 1], nodes[index])
    }
  }

  // ---------- A* ----------
  const stateCount = nodeCount * 3
  const seenStamp = new Int32Array(stateCount)
  const closedStamp = new Int32Array(stateCount)
  const gScore = new Float64Array(stateCount)
  const parentState = new Int32Array(stateCount)
  let runId = 0

  const search = (
    startNode: number,
    startPort: RoutePort,
    goalNode: number,
    goalPort: RoutePort,
    allowBridges: boolean,
    relaxed: boolean,
  ): number[] | null => {
    if (startNode === goalNode) return [startNode]
    runId += 1
    const run = runId
    const heapState: number[] = []
    const heapScore: number[] = []
    const heapPush = (state: number, score: number): void => {
      let index = heapState.length
      heapState.push(state)
      heapScore.push(score)
      while (index > 0) {
        const parent = (index - 1) >> 1
        if (heapScore[parent] <= score) break
        heapState[index] = heapState[parent]
        heapScore[index] = heapScore[parent]
        index = parent
      }
      heapState[index] = state
      heapScore[index] = score
    }
    const heapPop = (): number => {
      const top = heapState[0]
      const lastState = heapState.pop() as number
      const lastScore = heapScore.pop() as number
      const size = heapState.length
      if (size > 0) {
        let index = 0
        while (true) {
          const leftChild = index * 2 + 1
          if (leftChild >= size) break
          const rightChild = leftChild + 1
          const smallest = rightChild < size && heapScore[rightChild] < heapScore[leftChild] ? rightChild : leftChild
          if (heapScore[smallest] >= lastScore) break
          heapState[index] = heapState[smallest]
          heapScore[index] = heapScore[smallest]
          index = smallest
        }
        heapState[index] = lastState
        heapScore[index] = lastScore
      }
      return top
    }

    const goalIx = goalNode % nx
    const goalIy = Math.floor(goalNode / nx)
    const goalX = xs[goalIx]
    const goalY = ys[goalIy]
    const startState = startNode * 3 + startPort.axis
    // O primeiro passo não pode voltar por cima do stub que saiu da porta.
    const firstMoveBlocked = (nextNode: number): boolean => {
      if (startPort.side === 'R') return nextNode === startNode - 1
      if (startPort.side === 'L') return nextNode === startNode + 1
      if (startPort.side === 'T') return nextNode === startNode + nx
      return nextNode === startNode - nx
    }
    // A chegada à porta lateral precisa vir da esquerda ou de uma vertical:
    // entrar pelo lado direito faria o traço voltar sobre a própria seta. Nas
    // portas de topo/base, a seta entra em linha reta (vertical).
    const goalEntryAllowed = (fromNode: number, toNode: number): boolean => {
      if (toNode !== goalNode) return true
      if (goalPort.side === 'L') return fromNode !== goalNode + 1
      if (goalPort.side === 'R') return fromNode !== goalNode - 1
      if (goalPort.side === 'T') return fromNode === goalNode - nx
      return fromNode === goalNode + nx
    }
    seenStamp[startState] = run
    gScore[startState] = 0
    parentState[startState] = -1
    heapPush(startState, ROUTE_HEURISTIC_WEIGHT * (Math.abs(xs[startNode % nx] - goalX) + Math.abs(ys[Math.floor(startNode / nx)] - goalY)))

    let expansions = 0
    let curState = startState
    let curNode = startNode
    let curAxis: RouteAxis = startPort.axis
    let curG = 0

    // A função de relaxamento fica fora do laço: criar uma closure por
    // expansão era o principal custo do A* em quadros com muitos elos.
    const relax = (
      nextNode: number,
      moveAxis: 0 | 1,
      stepLength: number,
      edgeUsed: boolean,
    ): void => {
      if (blocked[nextNode]) return
      if (reservedStub[nextNode] && nextNode !== goalNode) return
      if (curNode === startNode && firstMoveBlocked(nextNode)) return
      if (!goalEntryAllowed(curNode, nextNode)) return
      let extra = 0
      const nextUsed = usedNode[nextNode] === 1
      const curUsed = usedNode[curNode] === 1
      if (nextUsed) {
        if (!allowBridges || edgeUsed) return
        if (curAxis !== 2 && curAxis !== moveAxis) return
        if (!relaxed) {
          const mask = usedMask[nextNode]
          if (moveAxis === 0) {
            if ((mask & (V_UP | V_DOWN)) !== (V_UP | V_DOWN)) return
          } else if ((mask & (H_LEFT | H_RIGHT)) !== (H_LEFT | H_RIGHT)) {
            return
          }
        }
        extra += crossingPenalty
      } else if (curUsed && curAxis !== 2 && curAxis !== moveAxis) {
        // Depois de atravessar uma ponte, o elo continua reto até sair dela.
        return
      }
      const bend = curAxis !== 2 && curAxis !== moveAxis ? bendPenalty : 0
      const candidateG = curG + stepLength + bend + extra
      const nextState = nextNode * 3 + moveAxis
      if (seenStamp[nextState] === run && gScore[nextState] <= candidateG + 1e-9) return
      seenStamp[nextState] = run
      gScore[nextState] = candidateG
      parentState[nextState] = curState
      const heuristic = Math.abs(xs[nextNode % nx] - goalX) + Math.abs(ys[Math.floor(nextNode / nx)] - goalY)
      heapPush(nextState, candidateG + ROUTE_HEURISTIC_WEIGHT * heuristic)
    }

    while (heapState.length > 0) {
      const state = heapPop()
      if (closedStamp[state] === run) continue
      closedStamp[state] = run
      const axis = state % 3
      const node = (state - axis) / 3
      if (node === goalNode) {
        const nodes: number[] = []
        let cursor = state
        while (cursor !== -1) {
          nodes.push(Math.floor(cursor / 3))
          cursor = parentState[cursor]
        }
        nodes.reverse()
        return nodes
      }
      expansions += 1
      if (expansions > (relaxed ? 250000 : 60000)) return null
      curState = state
      curNode = node
      curAxis = axis as RouteAxis
      curG = gScore[state]
      const ix = node % nx
      const iy = Math.floor(node / nx)

      if (ix + 1 < nx) relax(node + 1, 0, xs[ix + 1] - xs[ix], usedH[node] === 1)
      if (ix > 0) relax(node - 1, 0, xs[ix] - xs[ix - 1], usedH[node - 1] === 1)
      if (iy + 1 < ny) relax(node + nx, 1, ys[iy + 1] - ys[iy], usedV[node] === 1)
      if (iy > 0) relax(node - nx, 1, ys[iy] - ys[iy - 1], usedV[node - nx] === 1)
    }
    return null
  }

  // ---------- execução dos planos ----------
  const stubNodeOf = (port: RoutePort): number => nodeAt(port.sx, port.sy)
  const portAvailable = (port: RoutePort): boolean => {
    if (usedPorts.has(port.key)) return false
    const stub = stubNodeOf(port)
    return stub >= 0 && !blocked[stub] && !usedNode[stub]
  }

  const statsOf = (points: Array<[number, number]>): { length: number; bends: number } => ({
    length: polylineLength(points),
    bends: Math.max(0, points.length - 2),
  })

  const buildCandidate = (
    fullNodes: number[],
    crossings: number[],
    sourcePort: RoutePort,
    targetPort: RoutePort,
    penalty: number,
    family: string,
  ): RouteCandidate => {
    const points = simplifyRoute(fullNodes.map(pointOfNode))
    const stats = statsOf(points)
    return {
      family,
      fullNodes,
      points,
      crossings,
      cost: stats.length + stats.bends * bendPenalty + penalty + crossings.length * crossingPenalty,
      sourcePort,
      targetPort,
    }
  }

  const runPair = (
    src: RoutePort,
    tgt: RoutePort,
    family: string,
    penalty: number,
    allowBridges: boolean,
    relaxed: boolean,
  ): RouteCandidate | null => {
    const startNode = stubNodeOf(src)
    const goalNode = stubNodeOf(tgt)
    if (startNode < 0 || goalNode < 0) return null
    const gridPath = search(startNode, src, goalNode, tgt, allowBridges, relaxed)
    if (!gridPath || gridPath.length === 0) return null
    const prefix = gridNodesBetween(src.px, src.py, src.sx, src.sy)
    const fullNodes: number[] = prefix.length > 0 ? prefix.slice() : [startNode]
    for (const node of gridPath) {
      if (fullNodes[fullNodes.length - 1] !== node) fullNodes.push(node)
    }
    const suffix = gridNodesBetween(tgt.sx, tgt.sy, tgt.px, tgt.py)
    for (let index = 1; index < suffix.length; index += 1) fullNodes.push(suffix[index])
    const crossings = allowBridges ? gridPath.filter((node) => usedNode[node] === 1) : []
    return buildCandidate(fullNodes, crossings, src, tgt, penalty, family)
  }

  const orderedPairs = (sources: RoutePort[], targets: RoutePort[]): Array<{ src: RoutePort; tgt: RoutePort }> => {
    const pairs: Array<{ src: RoutePort; tgt: RoutePort }> = []
    const maxI = Math.min(sources.length, 8)
    const maxJ = Math.min(targets.length, 8)
    for (let sum = 0; sum <= maxI + maxJ - 2; sum += 1) {
      for (let i = 0; i < maxI; i += 1) {
        const j = sum - i
        if (j < 0 || j >= maxJ) continue
        pairs.push({ src: sources[i], tgt: targets[j] })
      }
    }
    return pairs
  }

  const tryFamily = (
    family: FamilyPlan,
    familyName: string,
    allowBridges: boolean,
    relaxed: boolean,
    maxAttempts: number,
  ): RouteCandidate | null => {
    let attempts = 0
    const pairs =
      family.kind === 'selfTop' || family.kind === 'selfBottom'
        ? family.sources.map((src, index) => ({ src, tgt: family.targets[index] })).filter((pair) => pair.tgt !== undefined)
        : orderedPairs(family.sources, family.targets)
    for (const pair of pairs) {
      if (!portAvailable(pair.src) || !portAvailable(pair.tgt)) continue
      attempts += 1
      if (attempts > maxAttempts) break
      const candidate = runPair(pair.src, pair.tgt, familyName, family.penalty, allowBridges, relaxed)
      if (candidate) return candidate
    }
    return null
  }

  const directPort = (bar: RouteBar, side: 'B' | 'T', x: number): RoutePort | null => {
    const boundaryY = pillBoundaryY(bar, side, x)
    if (boundaryY === null) return null
    return makePort(bar, side, x, boundaryY)
  }

  const tryDirect = (plan: LinkPlan): RouteCandidate | null => {
    if (!plan.direct) return null
    for (const x of plan.direct.xs) {
      const srcPort = directPort(plan.source, plan.direct.sourceSide, x)
      const tgtPort = directPort(plan.target, plan.direct.targetSide, x)
      if (!srcPort || !tgtPort || !portAvailable(srcPort) || !portAvailable(tgtPort)) continue
      const startStub = stubNodeOf(srcPort)
      const endStub = stubNodeOf(tgtPort)
      if (startStub < 0 || endStub < 0) continue
      const iyA = yIndex.get(r2(srcPort.sy))
      const iyB = yIndex.get(r2(tgtPort.sy))
      const ix = xIndex.get(r2(x))
      if (iyA === undefined || iyB === undefined || ix === undefined) continue
      let clear = true
      const from = Math.min(iyA, iyB)
      const to = Math.max(iyA, iyB)
      for (let iy = from; iy <= to; iy += 1) {
        const node = iy * nx + ix
        if (blocked[node] || usedNode[node] || (reservedStub[node] && node !== startStub && node !== endStub)) {
          clear = false
          break
        }
      }
      if (!clear) continue
      const fullNodes = gridNodesBetween(srcPort.px, srcPort.py, tgtPort.px, tgtPort.py)
      if (fullNodes.length < 2) continue
      return buildCandidate(fullNodes, [], srcPort, tgtPort, 0, 'direct')
    }
    return null
  }

  /**
   * Monta o caminho passando por cantos ortogonais conhecidos (porta → stub →
   * cotovelos → stub → porta), validando todos os nós entre os stubs contra
   * chips e elos já traçados. É o caminho rápido da Regra A: resolve a maior
   * parte dos elos sem chamar o A*.
   */
  const routeViaCorners = (
    srcPort: RoutePort,
    tgtPort: RoutePort,
    corners: Array<[number, number]>,
    familyName: string,
    penalty: number,
  ): RouteCandidate | null => {
    const cleaned: Array<[number, number]> = []
    for (const corner of corners) {
      const last = cleaned[cleaned.length - 1]
      if (!last || Math.abs(last[0] - corner[0]) > 1e-6 || Math.abs(last[1] - corner[1]) > 1e-6) cleaned.push(corner)
    }
    if (cleaned.length < 2) return null
    const fullNodes: number[] = []
    for (let index = 1; index < cleaned.length; index += 1) {
      const a = cleaned[index - 1]
      const b = cleaned[index]
      if (Math.abs(a[0] - b[0]) > 1e-6 && Math.abs(a[1] - b[1]) > 1e-6) return null
      const segment = gridNodesBetween(a[0], a[1], b[0], b[1])
      if (segment.length < 2) return null
      for (const node of segment) {
        if (fullNodes.length === 0 || fullNodes[fullNodes.length - 1] !== node) fullNodes.push(node)
      }
    }
    if (fullNodes.length < 2) return null
    const startStub = nodeAt(srcPort.sx, srcPort.sy)
    const endStub = nodeAt(tgtPort.sx, tgtPort.sy)
    const from = fullNodes.indexOf(startStub)
    const to = fullNodes.lastIndexOf(endStub)
    if (from < 0 || to < from) return null
    // Os stubs (porta → stub) ficam dentro do halo do próprio chip e são
    // ignorados; do stub de saída ao stub de chegada, tudo precisa estar livre.
    for (let index = from; index <= to; index += 1) {
      const node = fullNodes[index]
      if (blocked[node] || usedNode[node]) return null
      if (reservedStub[node] && node !== startStub && node !== endStub) return null
    }
    return buildCandidate(fullNodes, [], srcPort, tgtPort, penalty, familyName)
  }

  const elbowCandidates = (plan: LinkPlan): number[] => {
    // Saída: cotovelos fora do stub curto de saída (halo). Chegada: cotovelos
    // à esquerda do stub de pouso, nunca entre ele e a porta.
    const raw = [
      plan.source.x1 + gap,
      plan.source.x1 + clearance,
      plan.source.x1 + clearance + laneGap,
      plan.source.x1 + clearance + 2 * laneGap,
      plan.target.x0 - minApproach,
      plan.target.x0 - minApproach - laneGap,
      plan.target.x0 - minApproach - 2 * laneGap,
    ].map(r2)
    const list: number[] = []
    for (const value of raw) {
      if (!list.includes(value) && xIndex.has(value)) list.push(value)
    }
    return list
  }

  /**
   * Atalho de um único cotovelo: sai pela direita da origem e entra por cima
   * (ou por baixo) do destino. Ignora o halo do próprio par origem/destino —
   * o trecho só precisa ficar fora das pílulas e dos outros chips — para que
   * nós pequenos e colados possam curvar logo após a borda, como no exemplo
   * "direita e desce" da referência visual.
   */
  const shortEnterCandidate = (
    plan: LinkPlan,
    family: FamilyPlan,
    srcPort: RoutePort,
    tgtPort: RoutePort,
  ): RouteCandidate | null => {
    if (srcPort.side !== 'R' || (tgtPort.side !== 'T' && tgtPort.side !== 'B')) return null
    if (!portAvailable(srcPort) || !portAvailable(tgtPort)) return null
    const srcY = srcPort.py
    const targetX = tgtPort.sx
    if (targetX < srcPort.px - 1e-6 || targetX < plan.source.x1 - 1e-6) return null
    if (tgtPort.side === 'T' && tgtPort.py <= srcY + 1e-6) return null
    if (tgtPort.side === 'B' && tgtPort.py >= srcY - 1e-6) return null
    if (segmentBlockedByOtherBar(srcPort.px, srcY, targetX, srcY, plan.source.rowId, plan.target.rowId)) return null
    if (segmentBlockedByOtherBar(targetX, srcY, tgtPort.px, tgtPort.py, plan.source.rowId, plan.target.rowId)) return null

    const corners: Array<[number, number]> = [[srcPort.px, srcY]]
    if (targetX > srcPort.px + 1e-6) corners.push([targetX, srcY])
    corners.push([tgtPort.px, tgtPort.py])
    const fullNodes: number[] = []
    for (let index = 1; index < corners.length; index += 1) {
      const a = corners[index - 1]
      const b = corners[index]
      const segment = gridNodesBetween(a[0], a[1], b[0], b[1])
      if (segment.length < 2) return null
      for (const node of segment) {
        if (fullNodes.length === 0 || fullNodes[fullNodes.length - 1] !== node) fullNodes.push(node)
      }
    }
    const startStub = stubNodeOf(srcPort)
    const endStub = stubNodeOf(tgtPort)
    for (let index = 1; index < fullNodes.length - 1; index += 1) {
      const node = fullNodes[index]
      if (usedNode[node]) return null
      if (reservedStub[node] && node !== startStub && node !== endStub) return null
    }
    return buildCandidate(fullNodes, [], srcPort, tgtPort, family.penalty, 'fast')
  }

  // Entre caminhos rápidos livres, cada cotovelo vale 200 px equivalentes:
  // um L de um cotovelo vence um Z de dois cotovelos, salvo se for muito mais
  // longo (aí o Z continua compensando).
  const TEMPLATE_BEND_PRIORITY = 200
  const routeScore = (candidate: RouteCandidate): number =>
    Math.max(0, candidate.points.length - 2) * TEMPLATE_BEND_PRIORITY + candidate.cost

  /** Tenta os caminhos rápidos (Z, L de fuga, entrada por topo/base) da família. */
  const tryTemplates = (plan: LinkPlan, family: FamilyPlan): RouteCandidate | null => {
    if (family.kind === 'selfWrap') return null
    const sources = family.sources
    const targets = family.targets
    if (sources.length === 0 || targets.length === 0) return null
    const attempt = (srcPort: RoutePort, tgtPort: RoutePort, corners: Array<[number, number]>): RouteCandidate | null => {
      if (!portAvailable(srcPort) || !portAvailable(tgtPort)) return null
      return routeViaCorners(srcPort, tgtPort, corners, 'fast', family.penalty)
    }

    if (family.kind === 'selfTop' || family.kind === 'selfBottom') {
      const total = Math.min(sources.length, targets.length, 4)
      const liftY = family.kind === 'selfTop' ? plan.source.top - minApproach : plan.source.bottom + minApproach
      for (let index = 0; index < total; index += 1) {
        const srcPort = sources[index]
        const tgtPort = targets[index]
        const candidate = attempt(srcPort, tgtPort, [
          [srcPort.px, srcPort.py],
          [srcPort.px, liftY],
          [tgtPort.px, liftY],
          [tgtPort.px, tgtPort.py],
        ])
        if (candidate) return candidate
      }
      return null
    }

    // A ordem das portas é a prioridade (centro primeiro, depois as laterais):
    // o primeiro caminho rápido livre é o mais natural, sem precisar comparar
    // todos os pares.
    const pairs = orderedPairs(sources, targets)
    if (family.kind === 'r2l') {
      const elbows = elbowCandidates(plan)
      if (elbows.length === 0) return null
      for (const pair of pairs) {
        if (!portAvailable(pair.src) || !portAvailable(pair.tgt)) continue
        for (const elbowX of elbows) {
          // Sem voltar por cima do stub de saída nem invadir a aproximação
          // final: o cotovelo fica entre os dois stubs.
          if (elbowX < pair.src.sx - 1e-6 || elbowX > pair.tgt.sx + 1e-6) continue
          const candidate = attempt(pair.src, pair.tgt, [
            [pair.src.px, pair.src.py],
            [pair.src.sx, pair.src.sy],
            [elbowX, pair.src.sy],
            [elbowX, pair.tgt.sy],
            [pair.tgt.sx, pair.tgt.sy],
            [pair.tgt.px, pair.tgt.py],
          ])
          if (candidate) return candidate
        }
      }
    } else if (family.kind === 'drop') {
      for (const pair of pairs) {
        // A fuga desce à esquerda do stub de chegada; se caísse entre o stub
        // e a porta, a horizontal final viraria uma curva curta de retorno.
        if (pair.src.sx > pair.tgt.sx + 1e-6) continue
        const candidate = attempt(pair.src, pair.tgt, [
          [pair.src.px, pair.src.py],
          [pair.src.sx, pair.src.sy],
          [pair.src.sx, pair.tgt.sy],
          [pair.tgt.sx, pair.tgt.sy],
          [pair.tgt.px, pair.tgt.py],
        ])
        if (candidate) return candidate
      }
    } else {
      let bestEnter: RouteCandidate | null = null
      const consider = (candidate: RouteCandidate | null): void => {
        if (candidate && (!bestEnter || routeScore(candidate) < routeScore(bestEnter))) bestEnter = candidate
      }
      for (const pair of pairs) {
        if (!portAvailable(pair.src) || !portAvailable(pair.tgt)) continue
        consider(shortEnterCandidate(plan, family, pair.src, pair.tgt))
        // A entrada por topo/base desce em linha reta a partir do x do alvo;
        // esse x não pode ficar à esquerda da borda de saída da origem.
        if (pair.tgt.sx < pair.src.px - 1e-6) continue
        consider(attempt(pair.src, pair.tgt, [
          [pair.src.px, pair.src.py],
          [pair.src.sx, pair.src.sy],
          [pair.tgt.sx, pair.src.sy],
          [pair.tgt.sx, pair.tgt.sy],
          [pair.tgt.px, pair.tgt.py],
        ]))
      }
      return bestEnter
    }
    return null
  }

  /**
   * Rede de seguranca final do roteamento.
   *
   * Quando nenhum trilho livre sobra (nem com ponte), o elo ainda e
   * desenhado: sai pela direita da origem, desce no trilho da chegada e entra
   * pela esquerda do destino. Onde ele cruza outro elo, o corte em ponte abre
   * o vao. Uma dependencia que some do quadro e pior do que um elo cruzado.
   */
  const fallbackCandidate = (plan: LinkPlan): RouteCandidate | null => {
    const freePorts = (ports: RoutePort[]): RoutePort[] => {
      const free = ports.filter((port) => !usedPorts.has(port.key))
      return free.length > 0 ? free : ports
    }
    const sourcePorts = freePorts([...portsOf(plan.source, 'R'), ...portsOf(plan.source, 'B')])
    const targetPorts = freePorts([...portsOf(plan.target, 'L', true), ...portsOf(plan.target, 'T')])
    for (const srcPort of sourcePorts) {
      for (const tgtPort of targetPorts) {
        const startStub = nodeAt(srcPort.sx, srcPort.sy)
        const endStub = nodeAt(tgtPort.sx, tgtPort.sy)
        const corner = nodeAt(tgtPort.sx, srcPort.sy)
        if (startStub < 0 || endStub < 0 || corner < 0) continue
        const nodes: number[] = []
        const push = (node: number): void => {
          if (nodes[nodes.length - 1] !== node) nodes.push(node)
        }
        for (const node of gridNodesBetween(srcPort.px, srcPort.py, srcPort.sx, srcPort.sy)) push(node)
        push(corner)
        for (const node of gridNodesBetween(tgtPort.sx, tgtPort.sy, tgtPort.px, tgtPort.py)) push(node)
        if (nodes.length < 2) continue
        const crossings = nodes.filter((node) => usedNode[node] === 1)
        return buildCandidate(nodes, crossings, srcPort, tgtPort, ROUTE_FALLBACK_PENALTY, 'fallback')
      }
    }
    return null
  }

  const sortedPlans = [...plans].sort((a, b) => a.orderKey - b.orderKey || a.request.id.localeCompare(b.request.id))

  for (const plan of sortedPlans) {
    let chosen: RouteCandidate | null = tryDirect(plan)

    if (!chosen) {
      // Caminho rápido da Regra A: avalia Z, fuga pela base/topo e entrada
      // pelo topo/base. Entre os caminhos livres, vence o de menos cotovelos;
      // no empate, o mais curto. Assim um L de um cotovelo não perde para um
      // Z de dois cotovelos quando não há obstáculo.
      let bestScore = Number.POSITIVE_INFINITY
      for (const family of plan.families) {
        const candidate = tryTemplates(plan, family)
        if (!candidate) continue
        const score = routeScore(candidate)
        if (score < bestScore) {
          bestScore = score
          chosen = candidate
        }
      }
    }
    if (!chosen) {
      // Sem caminho rápido: A* ortogonal, primeiro sem nenhuma travessia.
      for (const family of plan.families) {
        const candidate = tryFamily(family, 'free', false, false, 2)
        if (candidate) {
          chosen = candidate
          break
        }
      }
    }
    if (!chosen) {
      // Por último: ponte em nós retos de outro elo, a 90°.
      for (const relaxed of [false, true]) {
        for (const family of plan.families) {
          const candidate = tryFamily(family, 'bridge', true, relaxed, relaxed ? 5 : 3)
          if (candidate) {
            chosen = candidate
            break
          }
        }
        if (chosen) break
      }
    }
    if (!chosen) {
      // Rede de seguranca: o elo e desenhado mesmo sem trilho livre, com vao
      // onde cruza outro elo. Dependencia que some do quadro e pior do que
      // elo cruzado.
      chosen = fallbackCandidate(plan)
    }
    if (!chosen) continue

    const bridgePoints = chosen.crossings.map(pointOfNode)
    const d = cutPathAtPoints(chosen.points, bridgePoints, ROUTE_BRIDGE_GAP)
    const totalLength = polylineLength(chosen.points)
    let marker = pointAtDistance(chosen.points, totalLength / 2)
    for (const point of bridgePoints) {
      if (Math.hypot(marker[0] - point[0], marker[1] - point[1]) < ROUTE_BRIDGE_GAP) {
        marker = pointAtDistance(chosen.points, Math.min(totalLength, totalLength / 2 + ROUTE_BRIDGE_GAP * 1.5))
      }
    }
    const bends = Math.max(0, chosen.points.length - 2)
    result.set(plan.request.id, {
      d,
      wraps: bends > 2 || bridgePoints.length > 0,
      marker: { x: r2(marker[0]), y: r2(marker[1]) },
      bridges: bridgePoints.map((point) => ({ x: point[0], y: point[1] })),
    })
    usedPorts.add(chosen.sourcePort.key)
    usedPorts.add(chosen.targetPort.key)
    markFullNodes(chosen.fullNodes)
  }

  return result
}
