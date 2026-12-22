import type { DependencyRow } from '@/types/domain'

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
