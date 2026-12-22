import type { TaskRow } from '@/types/domain'

export function hasChildren(tasks: TaskRow[], taskId: string): boolean {
  return tasks.some((task) => task.parent_id === taskId)
}

export function getChildren(tasks: TaskRow[], parentId: string | null): TaskRow[] {
  return tasks
    .filter((task) => task.parent_id === parentId)
    .sort((a, b) => a.position - b.position || a.created_at.localeCompare(b.created_at))
}

/** Retorna o id e todos os descendentes (subtarefas em qualquer profundidade). */
export function collectSubtreeIds(tasks: TaskRow[], rootIds: string[]): Set<string> {
  const childrenByParent = new Map<string, string[]>()
  for (const task of tasks) {
    if (!task.parent_id) continue
    const list = childrenByParent.get(task.parent_id)
    if (list) list.push(task.id)
    else childrenByParent.set(task.parent_id, [task.id])
  }

  const result = new Set<string>()
  const stack = [...rootIds]
  while (stack.length > 0) {
    const id = stack.pop() as string
    if (result.has(id)) continue
    result.add(id)
    for (const childId of childrenByParent.get(id) ?? []) stack.push(childId)
  }
  return result
}

/** Próxima posição de exibição entre os irmãos de um mesmo pai. */
export function nextPosition(tasks: TaskRow[], parentId: string | null): number {
  let max = -1
  for (const task of tasks) {
    if (task.parent_id === parentId && task.position > max) max = task.position
  }
  return max + 1
}

export function isDescendantOf(tasks: TaskRow[], candidateId: string, ancestorId: string): boolean {
  let current = tasks.find((task) => task.id === candidateId)?.parent_id ?? null
  const guard = new Set<string>()
  while (current) {
    if (current === ancestorId) return true
    if (guard.has(current)) return false
    guard.add(current)
    current = tasks.find((task) => task.id === current)?.parent_id ?? null
  }
  return false
}

/** Ordena tarefas para upsert com pais antes dos filhos (respeita a FK composta). */
export function sortTasksParentsFirst(tasks: TaskRow[]): TaskRow[] {
  const byId = new Map(tasks.map((task) => [task.id, task]))
  const depthOf = (task: TaskRow): number => {
    let depth = 0
    let current: TaskRow | undefined = task
    const guard = new Set<string>()
    while (current?.parent_id && byId.has(current.parent_id) && !guard.has(current.id)) {
      guard.add(current.id)
      depth += 1
      current = byId.get(current.parent_id)
    }
    return depth
  }
  return [...tasks].sort((a, b) => depthOf(a) - depthOf(b) || a.position - b.position)
}


export interface MoveTaskInput {
  id: string
  target?: string
  mode: string
  index?: number
}

export interface IndentTaskInput {
  id: string
  mode: boolean
}

export type TaskMutationResult =
  | { ok: true; tasks: TaskRow[]; changed: TaskRow[] }
  | { ok: false; message: string }

function sortSiblings(tasks: TaskRow[], parentId: string | null, excludeId?: string): TaskRow[] {
  return tasks
    .filter((task) => task.parent_id === parentId && task.id !== excludeId)
    .sort((a, b) => a.position - b.position || a.created_at.localeCompare(b.created_at))
}

/**
 * Reposiciona uma tarefa (reordenar, mover entre pais, indentar via arrastar no grid).
 * Retorna a nova lista e as tarefas alteradas para persistência.
 */
export function applyMoveTask(allTasks: TaskRow[], input: MoveTaskInput): TaskMutationResult {
  const before = new Map(allTasks.map((task) => [task.id, task]))
  const tasks = allTasks.map((task) => ({ ...task }))
  const task = tasks.find((item) => item.id === input.id)
  if (!task) return { ok: false, message: 'Atividade não encontrada.' }

  const oldParent = task.parent_id
  let newParent: string | null
  let orderedIds: string[]

  const ensureParentAllowed = (parentId: string | null): string | null => {
    if (!parentId) return null
    if (parentId === task.id) return 'Não é possível mover uma atividade para dentro dela mesma.'
    const parent = tasks.find((item) => item.id === parentId)
    if (!parent) return 'Atividade de destino não encontrada.'
    if (parent.is_milestone) return 'Marcos não podem receber subtarefas.'
    if (isDescendantOf(tasks, parentId, task.id)) {
      return 'Não é possível mover uma atividade para dentro de uma de suas subtarefas.'
    }
    return null
  }

  if (input.mode === 'child') {
    if (!input.target) return { ok: false, message: 'Destino inválido.' }
    const target = tasks.find((item) => item.id === input.target)
    if (!target) return { ok: false, message: 'Atividade de destino não encontrada.' }
    const error = ensureParentAllowed(target.id)
    if (error) return { ok: false, message: error }
    newParent = target.id
    orderedIds = sortSiblings(tasks, newParent, task.id).map((item) => item.id)
    const index = typeof input.index === 'number' ? Math.min(Math.max(input.index, 0), orderedIds.length) : orderedIds.length
    orderedIds.splice(index, 0, task.id)
  } else if (input.mode === 'before' || input.mode === 'after') {
    if (!input.target) return { ok: false, message: 'Destino inválido.' }
    const target = tasks.find((item) => item.id === input.target)
    if (!target || target.id === task.id) return { ok: true, tasks: allTasks, changed: [] }
    if (isDescendantOf(tasks, target.id, task.id)) {
      return { ok: false, message: 'Não é possível mover uma atividade para dentro de uma de suas subtarefas.' }
    }
    newParent = target.parent_id
    const error = ensureParentAllowed(newParent)
    if (error) return { ok: false, message: error }
    orderedIds = sortSiblings(tasks, newParent, task.id).map((item) => item.id)
    const targetIndex = orderedIds.indexOf(target.id)
    orderedIds.splice(input.mode === 'before' ? targetIndex : targetIndex + 1, 0, task.id)
  } else if (input.mode === 'up' || input.mode === 'down') {
    orderedIds = sortSiblings(tasks, oldParent).map((item) => item.id)
    const currentIndex = orderedIds.indexOf(task.id)
    const swapWith = input.mode === 'up' ? currentIndex - 1 : currentIndex + 1
    if (currentIndex < 0 || swapWith < 0 || swapWith >= orderedIds.length) {
      return { ok: true, tasks: allTasks, changed: [] }
    }
    const temp = orderedIds[currentIndex]
    orderedIds[currentIndex] = orderedIds[swapWith]
    orderedIds[swapWith] = temp
    newParent = oldParent
  } else {
    return { ok: true, tasks: allTasks, changed: [] }
  }

  task.parent_id = newParent
  orderedIds.forEach((id, index) => {
    const item = tasks.find((candidate) => candidate.id === id)
    if (item) item.position = index
  })

  if (oldParent !== newParent) {
    sortSiblings(tasks, oldParent).forEach((item, index) => {
      item.position = index
    })
  }

  const changed = tasks.filter((item) => {
    const original = before.get(item.id)
    return !original || original.parent_id !== item.parent_id || original.position !== item.position
  })
  return { ok: true, tasks, changed }
}

/** Indenta (torna filha da irmã anterior) ou desindenta uma tarefa. */
export function applyIndentTask(allTasks: TaskRow[], input: IndentTaskInput): TaskMutationResult {
  const before = new Map(allTasks.map((task) => [task.id, task]))
  const tasks = allTasks.map((task) => ({ ...task }))
  const task = tasks.find((item) => item.id === input.id)
  if (!task) return { ok: false, message: 'Atividade não encontrada.' }

  const oldParent = task.parent_id
  let newParent: string | null = oldParent
  let orderedIds: string[]

  if (input.mode) {
    const siblings = sortSiblings(tasks, task.parent_id)
    const index = siblings.findIndex((item) => item.id === task.id)
    if (index <= 0) return { ok: false, message: 'Não há atividade anterior no mesmo nível para recuar.' }
    const previous = siblings[index - 1]
    if (previous.is_milestone) return { ok: false, message: 'Marcos não podem receber subtarefas.' }
    newParent = previous.id
    orderedIds = sortSiblings(tasks, previous.id, task.id).map((item) => item.id)
    orderedIds.push(task.id)
  } else {
    if (!task.parent_id) return { ok: true, tasks: allTasks, changed: [] }
    const parent = tasks.find((item) => item.id === task.parent_id)
    if (!parent) return { ok: true, tasks: allTasks, changed: [] }
    newParent = parent.parent_id
    if (newParent) {
      const grandParent = tasks.find((item) => item.id === newParent)
      if (grandParent?.is_milestone) return { ok: false, message: 'Marcos não podem receber subtarefas.' }
    }
    orderedIds = sortSiblings(tasks, newParent, task.id).map((item) => item.id)
    const parentIndex = orderedIds.indexOf(parent.id)
    orderedIds.splice(parentIndex >= 0 ? parentIndex + 1 : orderedIds.length, 0, task.id)
  }

  task.parent_id = newParent
  orderedIds.forEach((id, index) => {
    const item = tasks.find((candidate) => candidate.id === id)
    if (item) item.position = index
  })
  if (oldParent !== newParent) {
    sortSiblings(tasks, oldParent).forEach((item, index) => {
      item.position = index
    })
  }

  const changed = tasks.filter((item) => {
    const original = before.get(item.id)
    return !original || original.parent_id !== item.parent_id || original.position !== item.position
  })
  return { ok: true, tasks, changed }
}
