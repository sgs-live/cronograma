import { NEUTRAL_TASK_COLOR } from '@/domain/colors'
import type { DependencyRow, TaskRow } from '@/types/domain'

/**
 * Dataset da composição sobre o quadro dos cronogramas.
 *
 * A composição é lida no mesmo formato do cronograma específico: a lista de
 * atividades à esquerda e a linha do tempo à direita. A diferença é que cada
 * cronograma entra como um agrupamento (a linha de fora, com a cor de
 * identificação) e as atividades dele ficam abaixo.
 *
 * Os ids são prefixados pelo id do cronograma, para que as atividades de
 * cronogramas diferentes convivam sem colidir.
 */

/** Prefixo do agrupamento que representa um cronograma na composição. */
export const COMPOSITION_GROUP_PREFIX = 'group:'

export interface CompositionSource {
  projectId: string
  projectName: string
  color: string | null
  visible: boolean
  tasks: TaskRow[]
  dependencies: DependencyRow[]
}

/** Id do agrupamento (cronograma) dentro da composição. */
export function compositionGroupId(projectId: string): string {
  return COMPOSITION_GROUP_PREFIX + projectId
}

/** Id de uma atividade dentro da composição. */
export function compositionTaskId(projectId: string, taskId: string): string {
  return projectId + ':' + taskId
}

/**
 * Atividade de origem de cada linha da composição.
 *
 * O id da linha é prefixado pelo cronograma, para que as atividades de
 * cronogramas diferentes convivam sem colidir; a folha de caderno (com as
 * anotações) é a da atividade de origem.
 */
export function compositionSourceTasks(sources: CompositionSource[]): Map<string, TaskRow> {
  const map = new Map<string, TaskRow>()
  for (const source of sources) {
    for (const task of source.tasks) {
      map.set(compositionTaskId(source.projectId, task.id), task)
    }
  }
  return map
}

export interface CompositionDataset {
  /** Atividades de todos os cronogramas, com o cronograma como agrupamento. */
  tasks: TaskRow[]
  /** Vínculos com as pontas apontando para as atividades da composição. */
  dependencies: DependencyRow[]
}

/**
 * Monta o dataset combinado da composição.
 *
 * - Cada cronograma visível vira um agrupamento, com a cor de identificação
 *   e o período que abrange as suas atividades.
 * - As atividades mantêm a hierarquia do próprio cronograma; a raiz passa a
 *   pendurar no agrupamento.
 * - Os períodos são os mesmos do cronograma: a composição compara os
 *   cronogramas na mesma escala, e as colunas de semana do quadro já são a
 *   grade de leitura — a barra não é esticada até a borda da semana.
 * - Os vínculos só existem dentro do cronograma de origem.
 */
export function buildCompositionDataset(sources: CompositionSource[]): CompositionDataset {
  const tasks: TaskRow[] = []
  const dependencies: DependencyRow[] = []

  for (const source of sources) {
    if (!source.visible || source.tasks.length === 0) continue

    const groupId = compositionGroupId(source.projectId)
    const color = source.color ?? NEUTRAL_TASK_COLOR

    let minStart: string | null = null
    let maxEnd: string | null = null
    for (const task of source.tasks) {
      if (task.start_date && (!minStart || task.start_date < minStart)) minStart = task.start_date
      const end = task.end_date ?? task.start_date
      if (end && (!maxEnd || end > maxEnd)) maxEnd = end
    }

    // O agrupamento é o próprio cronograma: começa e termina nas atividades
    // extremas dele.
    tasks.push({
      id: groupId,
      project_id: source.projectId,
      parent_id: null,
      name: source.projectName,
      description: '',
      start_date: minStart ?? '',
      end_date: maxEnd ?? '',
      progress: 0,
      color,
      position: 0,
      is_milestone: false,
      sector_name: null,
      responsible_name: null,
      created_at: '',
      updated_at: '',
    })

    for (const task of source.tasks) {
      tasks.push({
        ...task,
        id: compositionTaskId(source.projectId, task.id),
        parent_id: task.parent_id
          ? compositionTaskId(source.projectId, task.parent_id)
          : groupId,
        start_date: task.start_date,
        end_date: task.end_date,
        // A composicao nao mostra as etiquetas de setor sobre a barra: na
        // leitura comparada elas poluem o grafico e se sobrepoem as barras
        // vizinhas.
        sector_name: null,
      })
    }

    for (const dep of source.dependencies) {
      dependencies.push({
        ...dep,
        id: compositionTaskId(source.projectId, dep.id),
        predecessor_id: compositionTaskId(source.projectId, dep.predecessor_id),
        successor_id: compositionTaskId(source.projectId, dep.successor_id),
      })
    }
  }

  return { tasks, dependencies }
}

/**
 * Atividades que agrupam outras (o cronograma e as atividades com
 * subtarefas): são as linhas que nascem recolhidas.
 */
export function compositionParentIds(tasks: TaskRow[]): Set<string> {
  const ids = new Set<string>()
  for (const task of tasks) {
    if (task.parent_id) ids.add(task.parent_id)
  }
  return ids
}
