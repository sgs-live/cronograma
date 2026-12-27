import type { DependencyRow, TaskRow } from '@/types/domain'
import { collectSubtreeIds, computeEffectiveRanges, differenceInDays } from '@/domain/tasks'
import { addDaysISO } from '@/lib/dates'

export function hasDependency(dependencies: DependencyRow[], predecessorId: string, successorId: string): boolean {
  return dependencies.some((dep) => dep.predecessor_id === predecessorId && dep.successor_id === successorId)
}

/**
 * Verifica se adicionar a dependência predecessor -> successor criaria um ciclo.
 * As dependências existentes formam arestas predecessor -> successor.
 */
export function wouldCreateDependencyCycle(
  dependencies: DependencyRow[],
  predecessorId: string,
  successorId: string,
): boolean {
  if (predecessorId === successorId) return true

  const outgoing = new Map<string, string[]>()
  for (const dep of dependencies) {
    const list = outgoing.get(dep.predecessor_id)
    if (list) list.push(dep.successor_id)
    else outgoing.set(dep.predecessor_id, [dep.successor_id])
  }

  // Novo ciclo existe se já houver caminho de successorId até predecessorId.
  const stack = [successorId]
  const visited = new Set<string>()
  while (stack.length > 0) {
    const current = stack.pop() as string
    if (current === predecessorId) return true
    if (visited.has(current)) continue
    visited.add(current)
    for (const next of outgoing.get(current) ?? []) stack.push(next)
  }
  return false
}

/**
 * Papel de uma atividade (ou de um vínculo) na cadeia exibida.
 * - `before`: vem antes da atividade selecionada (laranja);
 * - `after`: vem depois (verde);
 * - `selected`: a atividade selecionada (branco);
 * - `neutral': fora da cadeia (esmaecido).
 */
export type ChainRole = 'before' | 'after' | 'selected' | 'neutral'

/** A cadeia de dependências de uma atividade. */
export interface DependencyChain {
  /** Predecessoras diretas e indiretas (atividades que vêm antes). */
  before: Set<string>
  /** Sucessoras diretas e indiretas (atividades que vêm depois). */
  after: Set<string>
}

function pushEdge(edges: Map<string, string[]>, from: string, to: string): void {
  const list = edges.get(from)
  if (list) list.push(to)
  else edges.set(from, [to])
}

/** Ids alcançáveis a partir de `from`, seguindo as arestas informadas. */
function reachableFrom(from: string, edges: Map<string, string[]>): Set<string> {
  const visited = new Set<string>()
  const stack = [from]
  while (stack.length > 0) {
    const current = stack.pop() as string
    for (const next of edges.get(current) ?? []) {
      if (visited.has(next)) continue
      visited.add(next)
      stack.push(next)
    }
  }
  return visited
}

/**
 * Cadeia de dependências de uma atividade: predecessoras e sucessoras,
 * diretas e indiretas.
 */
export function buildDependencyChain(dependencies: DependencyRow[], taskId: string): DependencyChain {
  const successors = new Map<string, string[]>()
  const predecessors = new Map<string, string[]>()
  for (const dep of dependencies) {
    pushEdge(successors, dep.predecessor_id, dep.successor_id)
    pushEdge(predecessors, dep.successor_id, dep.predecessor_id)
  }
  return {
    before: reachableFrom(taskId, predecessors),
    after: reachableFrom(taskId, successors),
  }
}

/** Atividade que pode virar predecessora no campo "Depende de". */
export interface DependencyCandidate {
  id: string
  name: string
  /** Número exibido da atividade (ordem atual do quadro). */
  number: number | null
  /** Atividade pai (grupo) da candidata. */
  parentId: string | null
  /** Nome da atividade pai. */
  parentName: string | null
  isMilestone: boolean
  /** Início do período efetivo da atividade (YYYY-MM-DD). */
  start: string | null
}

/**
 * Candidatas do campo "Depende de" da atividade editada.
 *
 * Ficam de fora:
 * - a própria atividade;
 * - seus ancestrais (a atividade pai e os grupos acima dela);
 * - suas subtarefas;
 * - os agrupamentos (atividades que têm subtarefas): eles só agrupam, não são
 *   atividades reais — e no quadro aparecem como o grupo que comandam;
 * - qualquer atividade que fecharia um ciclo com as dependências já
 *   cadastradas.
 */
export function listPredecessorCandidates(
  tasks: TaskRow[],
  dependencies: DependencyRow[],
  taskId: string,
  numbers: Map<string, number>,
): DependencyCandidate[] {
  const byId = new Map(tasks.map((task) => [task.id, task]))
  const ranges = computeEffectiveRanges(tasks)

  const excluded = new Set<string>()
  for (const id of collectSubtreeIds(tasks, [taskId])) excluded.add(id)

  // Ancestrais: a atividade não depende do próprio grupo nem de um grupo acima.
  const guard = new Set<string>()
  let parentId = byId.get(taskId)?.parent_id ?? null
  while (parentId && byId.has(parentId) && !guard.has(parentId)) {
    guard.add(parentId)
    excluded.add(parentId)
    parentId = byId.get(parentId)?.parent_id ?? null
  }

  // As atividades que agrupam subtarefas são apenas agrupamento: não entram
  // na lista (continuam aparecendo como cabeçalho do grupo das suas filhas).
  const groupers = new Set<string>()
  for (const task of tasks) {
    if (task.parent_id) groupers.add(task.parent_id)
  }

  const result: DependencyCandidate[] = []
  for (const task of tasks) {
    if (excluded.has(task.id)) continue
    if (groupers.has(task.id)) continue
    // Uma candidata que já leva (indiretamente) até a atividade fecha um ciclo.
    if (wouldCreateDependencyCycle(dependencies, task.id, taskId)) continue
    const parent = task.parent_id ? byId.get(task.parent_id) : undefined
    result.push({
      id: task.id,
      name: task.name,
      number: numbers.get(task.id) ?? null,
      parentId: task.parent_id ?? null,
      parentName: parent?.name ?? null,
      isMilestone: task.is_milestone,
      start: ranges.get(task.id)?.start ?? task.start_date,
    })
  }

  result.sort((a, b) => (a.number ?? 0) - (b.number ?? 0))
  return result
}

/** Grupo de opções do campo "Depende de" (uma atividade pai). */
export interface DependencyCandidateGroup {
  id: string
  label: string
  items: DependencyCandidate[]
}

/** Agrupa as candidatas pela atividade pai, preservando a ordem do quadro. */
export function groupDependencyCandidates(candidates: DependencyCandidate[]): DependencyCandidateGroup[] {
  const groups = new Map<string, DependencyCandidateGroup>()
  for (const candidate of candidates) {
    const key = candidate.parentId ?? ''
    let group = groups.get(key)
    if (!group) {
      group = {
        id: candidate.parentId ?? 'root',
        label: candidate.parentName ?? 'Sem grupo',
        items: [],
      }
      groups.set(key, group)
    }
    group.items.push(candidate)
  }
  return [...groups.values()]
}

/** Conflito de datas: a sucessora começa antes da predecessora. */
export interface DependencyDateConflict {
  predecessorId: string
  predecessorName: string
  predecessorNumber: number | null
  /** Início da predecessora (YYYY-MM-DD). */
  predecessorStart: string
  /** Início da atividade editada. */
  successorStart: string
}

/**
 * Conflitos de datas entre as predecessoras escolhidas e a atividade editada.
 * Começar no mesmo dia ou depois é válido; começar antes é conflito.
 */
export function detectDependencyDateConflicts(
  predecessors: DependencyCandidate[],
  successorStart: string,
): DependencyDateConflict[] {
  const conflicts: DependencyDateConflict[] = []
  for (const predecessor of predecessors) {
    if (!predecessor.start) continue
    if (predecessor.start <= successorStart) continue
    conflicts.push({
      predecessorId: predecessor.id,
      predecessorName: predecessor.name,
      predecessorNumber: predecessor.number,
      predecessorStart: predecessor.start,
      successorStart,
    })
  }
  return conflicts
}

/**
 * Ajuste sugerido: o início vai para o começo mais tardio entre as
 * predecessoras em conflito, preservando a duração da atividade.
 */
export function alignDatesToPredecessors(
  start: string,
  end: string,
  conflicts: DependencyDateConflict[],
): { start: string; end: string } {
  if (conflicts.length === 0) return { start, end }
  const target = conflicts.reduce(
    (latest, conflict) => (conflict.predecessorStart > latest ? conflict.predecessorStart : latest),
    start,
  )
  const duration = differenceInDays(end, start)
  return { start: target, end: addDaysISO(target, duration) }
}
