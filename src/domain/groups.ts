import type { GroupRow, TaskRow } from '@/types/domain'

/** Paleta de cores oferecida na definição dos grupos. */
export const GROUP_PALETTE = [
  '#2563eb',
  '#16a34a',
  '#d97706',
  '#dc2626',
  '#7c3aed',
  '#0891b2',
  '#db2777',
  '#475569',
] as const

/** Cor das atividades que não pertencem a nenhum grupo. */
export const NEUTRAL_GROUP_COLOR = '#64748b'

/**
 * Opacidade da parte não concluída da barra.
 *
 * A barra é desenhada em duas camadas: a parte concluída usa a cor do grupo
 * de forma sólida e a parte pendente usa a mesma cor de forma translúcida.
 * Assim, 100 por cento de progresso deixa a barra totalmente sólida, 0 por
 * cento a deixa totalmente translúcida e valores intermediários mostram o
 * quanto ainda falta.
 */
export const PENDING_ALPHA = 0.28

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/
const BAR_BORDER = 'rgba(15,23,42,.28)'
const BAR_TEXT_SHADOW = '0 1px 2px rgba(15,23,42,.55)'

/** Valida uma cor no formato hexadecimal usado pelo banco. */
export function isValidGroupColor(value: string | null | undefined): boolean {
  return typeof value === 'string' && HEX_COLOR.test(value)
}

/** Converte uma cor hexadecimal em rgba() com a opacidade informada. */
export function withAlpha(color: string, alpha: number): string {
  const hex = color.replace('#', '')
  const r = parseInt(hex.slice(0, 2), 16)
  const g = parseInt(hex.slice(2, 4), 16)
  const b = parseInt(hex.slice(4, 6), 16)
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

/** Índice dos grupos do cronograma por id. */
export function indexGroups(groups: GroupRow[]): Map<string, GroupRow> {
  return new Map(groups.map((group) => [group.id, group]))
}

/** Cor do grupo (hexadecimal) ou null quando o grupo não existe ou tem cor inválida. */
export function resolveGroupColor(groupId: string | null | undefined, groups: Map<string, GroupRow>): string | null {
  if (!groupId) return null
  const group = groups.get(groupId)
  if (!group) return null
  return isValidGroupColor(group.color) ? group.color : null
}

/**
 * Cor efetiva de uma atividade: sempre a cor do grupo a que ela pertence.
 * Atividades sem grupo usam a cor neutra.
 */
export function taskColor(task: TaskRow, groups: Map<string, GroupRow>): string {
  return resolveGroupColor(task.group_id, groups) ?? NEUTRAL_GROUP_COLOR
}

/** Nome do grupo da atividade, para a coluna "Grupo" da grade. */
export function taskGroupName(task: TaskRow, groups: Map<string, GroupRow>): string {
  if (!task.group_id) return ''
  return groups.get(task.group_id)?.name ?? ''
}

/** Rótulo de grupo por atividade, usado na coluna "Grupo" da grade. */
export function buildGroupLabels(tasks: TaskRow[], groups: Map<string, GroupRow>): Map<string, string> {
  const labels = new Map<string, string>()
  for (const task of tasks) labels.set(task.id, taskGroupName(task, groups))
  return labels
}

/** Contagem de atividades por grupo (para o painel de grupos). */
export function countTasksByGroup(tasks: TaskRow[]): Map<string, number> {
  const counts = new Map<string, number>()
  for (const task of tasks) {
    if (!task.group_id) continue
    counts.set(task.group_id, (counts.get(task.group_id) ?? 0) + 1)
  }
  return counts
}

export interface BarColorInput {
  /** Id do nó no SVAR (prefixado quando a visualização é uma composição). */
  nodeId: string
  /** Cor do grupo da atividade. */
  color: string
  /** Marcos não têm progresso: usam a cor sólida. */
  isMilestone: boolean
}

/**
 * CSS dinâmico das barras do gráfico.
 *
 * - parte concluída (classe wx-progress-percent): cor do grupo, sólida;
 * - parte pendente (fundo da barra): cor do grupo, translúcida;
 * - marcos: cor do grupo, sólida.
 */
export function buildBarColorStyle(bars: BarColorInput[]): string {
  const rules: string[] = []

  for (const bar of bars) {
    const solid = bar.color
    const pending = withAlpha(bar.color, PENDING_ALPHA)

    // O SVAR prefixa o id da atividade com ":" em alguns elementos do DOM.
    for (const selector of [
      '.cg-gantt-host .wx-bar[data-task-id="' + bar.nodeId + '"]',
      '.cg-gantt-host .wx-bar[data-task-id=":' + bar.nodeId + '"]',
    ]) {
      if (bar.isMilestone) {
        rules.push(selector + '{background-color:' + solid + ';border-color:' + solid + ';}')
        rules.push(selector + ' .wx-content{background-color:' + solid + ';border-color:' + solid + ';}')
      } else {
        rules.push(selector + '{background-color:' + pending + ';border-color:' + BAR_BORDER + ';}')
        rules.push(selector + ' .wx-progress-percent{background-color:' + solid + ';}')
        // O texto branco sobre a parte translúcida precisa de sombra para leitura.
        rules.push(selector + ' .wx-content{color:#fff;text-shadow:' + BAR_TEXT_SHADOW + ';}')
      }
    }
  }

  return rules.join('')
}

/** Marcador de cor do grupo na grade, ao lado do nome da atividade. */
export function buildGroupDotStyle(nodeId: string, color: string): string {
  const dot =
    'content:"";display:inline-block;width:8px;height:8px;margin-right:6px;border-radius:9999px;' +
    'background-color:' +
    color +
    ';vertical-align:middle;flex-shrink:0;'
  const cellSelector = [
    '.cg-gantt-host .wx-cell[data-row-id="' + nodeId + '"][data-col-id=":text"] .wx-text::before',
    '.cg-gantt-host .wx-cell[data-row-id="' + nodeId + '"][data-col-id="text"] .wx-text::before',
    '.cg-gantt-host .wx-cell[data-row-id=":' + nodeId + '"][data-col-id=":text"] .wx-text::before',
    '.cg-gantt-host .wx-cell[data-row-id=":' + nodeId + '"][data-col-id="text"] .wx-text::before',
  ].join(',')
  return cellSelector + '{' + dot + '}'
}
