/**
 * Paleta de cores das atividades.
 *
 * A cor pertence à tarefa; as subtarefas usam o tom claro dela.
 */
export const TASK_PALETTE = [
  '#2563eb',
  '#16a34a',
  '#d97706',
  '#dc2626',
  '#7c3aed',
  '#0891b2',
  '#db2777',
  '#475569',
  '#f4bc4f',
  '#c0c662',
  '#f48e5e',
  '#3db2d3',
  '#f5636d',
  '#64748b',
] as const

/** Cor usada quando a atividade não tem cor definida. */
export const NEUTRAL_TASK_COLOR = '#64748b'

/**
 * Cores da cadeia de dependências.
 * - laranja: a atividade vem antes (predecessora da selecionada);
 * - verde: a atividade vem depois (sucessora da selecionada);
 * - branco: a atividade selecionada.
 */
export const DEPENDENCY_BEFORE_COLOR = '#f2a33c'
export const DEPENDENCY_AFTER_COLOR = '#3ec98a'
/** Cor dos vínculos que não fazem parte da cadeia em exibição. */
export const DEPENDENCY_NEUTRAL_COLOR = '#4d7ea8'
/** Cor do nó selecionado (o mesmo branco das linhas de destaque). */
export const SELECTED_NODE_COLOR = '#f2f6fb'


/**
 * Opacidade da parte pendente da barra.
 *
 * A barra é pintada em duas camadas: a parte concluída, sólida, e a parte
 * pendente, na mesma cor com esta opacidade (o fundo aparece por baixo).
 */
export const PENDING_BAR_OPACITY = 0.45

const HEX_COLOR = /^#[0-9a-f]{6}$/i

/** Valida uma cor no formato hexadecimal usado pelo banco. */
export function isValidTaskColor(value: string | null | undefined): boolean {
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
export interface BarColorInput {
  /** Id do nó no SVAR (prefixado quando a visualização é uma composição). */
  nodeId: string
  /** Cor da atividade. */
  color: string
  /** Marcos não têm progresso: usam a cor sólida. */
  isMilestone: boolean
}

const BAR_BORDER = 'rgba(15,23,42,.28)'
const BAR_TEXT_SHADOW = '0 1px 2px rgba(15,23,42,.55)'

/**
 * CSS dinâmico das barras da composição (o SVAR desenha a barra em DOM).
 *
 * - parte concluída (classe wx-progress-percent): cor sólida;
 * - parte pendente (fundo da barra): cor translúcida;
 * - marcos: cor sólida.
 */
export function buildBarColorStyle(bars: BarColorInput[]): string {
  const rules: string[] = []

  for (const bar of bars) {
    const solid = bar.color
    const pending = withAlpha(bar.color, 0.28)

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
