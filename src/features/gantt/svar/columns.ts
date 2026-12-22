import type { IColumnConfig } from '@svar-ui/react-gantt'

/**
 * Colunas da grade do SVAR.
 *
 * Regra do SVAR: a largura que sobra no painel é sempre entregue à coluna
 * marcada com `flexgrow` (o `width` dela vira 1px e o espaço extra vem do
 * flexbox). Consequência: se a coluna flexível estiver no meio da tabela, o
 * arraste da borda direita de uma coluna à sua direita não move a borda — a
 * coluna flexível cresce no lugar e leva a borda junto.
 *
 * Por isso a coluna flexível é sempre a ÚLTIMA: assim todas as demais podem
 * ser redimensionadas e a borda arrastada acompanha o arraste.
 */
export const BASE_COLUMNS: IColumnConfig[] = [
  { id: 'text', header: 'Atividade', width: 240, editor: 'text' },
  { id: 'start', header: 'Início', width: 104, align: 'center', editor: 'datepicker' },
  { id: 'end', header: 'Término', width: 104, align: 'center', editor: 'datepicker' },
  { id: 'progress', header: '%', width: 52, align: 'center', flexgrow: 1 },
]

/** Colunas da grade na visualização de composição (somente leitura). */
export const COMPOSITION_COLUMNS: IColumnConfig[] = [
  { id: 'text', header: 'Atividade', width: 260 },
  { id: 'start', header: 'Início', width: 104, align: 'center' },
  { id: 'end', header: 'Término', width: 104, align: 'center' },
  { id: 'progress', header: '%', width: 52, align: 'center', flexgrow: 1 },
]

/**
 * Colunas do editor de cronograma: "Grupo" + colunas base.
 * A grade do SVAR descarta o campo `data` da tarefa, então a coluna "Grupo"
 * consulta o rótulo pelo id da linha.
 */
export function buildScheduleColumns(groupLabels: Map<string, string>): IColumnConfig[] {
  return [
    {
      id: 'group',
      header: 'Grupo',
      width: 170,
      getter: (row) => groupLabels.get(String(row.id)) ?? '',
    },
    ...BASE_COLUMNS,
  ]
}

/**
 * Indica se a configuração respeita a regra do SVAR: exatamente uma coluna
 * flexível, e ela é a última (as demais ficam com largura fixa).
 */
export function hasFlexibleColumnLast(columns: IColumnConfig[]): boolean {
  const flexible = columns.filter((column) => Boolean(column.flexgrow))
  if (flexible.length !== 1) return false
  return columns[columns.length - 1]?.id === flexible[0].id
}
