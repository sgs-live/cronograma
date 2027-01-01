import type { TaskRow } from '@/types/domain'
import { addDaysISO } from '@/lib/dates'

export interface TaskRange {
  start: string | null
  end: string | null
}

/**
 * Período efetivo de cada tarefa: união do período próprio da tarefa com o
 * período dos descendentes (transitivamente).
 *
 * Uma atividade com subtarefas é exibida como resumo no Gantt. O resumo
 * mantém o período informado na criação e o expande quando uma subtarefa
 * ultrapassa esse intervalo — assim a barra do pai sempre abrange as barras
 * dos filhos, sem encurtar o prazo que o usuário definiu.
 */
export function computeEffectiveRanges(tasks: TaskRow[]): Map<string, TaskRange> {
  const byId = new Map(tasks.map((task) => [task.id, task]))
  const childrenByParent = new Map<string, TaskRow[]>()

  for (const task of tasks) {
    if (!task.parent_id || !byId.has(task.parent_id)) continue
    const list = childrenByParent.get(task.parent_id)
    if (list) list.push(task)
    else childrenByParent.set(task.parent_id, [task])
  }

  const cache = new Map<string, TaskRange>()
  const visiting = new Set<string>()

  const resolve = (taskId: string): TaskRange => {
    const cached = cache.get(taskId)
    if (cached) return cached
    const task = byId.get(taskId)
    if (!task) return { start: null, end: null }
    // Proteção contra ciclos na hierarquia (o banco também os impede).
    if (visiting.has(taskId)) return { start: task.start_date, end: task.end_date }

    visiting.add(taskId)
    let start: string | null = task.start_date
    let end: string | null = task.end_date

    for (const child of childrenByParent.get(taskId) ?? []) {
      const childRange = resolve(child.id)
      if (childRange.start && (!start || childRange.start < start)) start = childRange.start
      if (childRange.end && (!end || childRange.end > end)) end = childRange.end
    }

    visiting.delete(taskId)
    const range: TaskRange = { start, end }
    cache.set(taskId, range)
    return range
  }

  for (const task of tasks) resolve(task.id)
  return cache
}

/**
 * Progresso efetivo de cada atividade.
 *
 * Uma atividade sem subtarefas mostra o próprio progresso. Uma atividade com
 * subtarefas é um resumo: o progresso exibido é a média do progresso efetivo
 * das subtarefas (recursivamente), para que o chip da tarefa acompanhe a
 * conclusão das subtarefas.
 */
export function computeEffectiveProgress(tasks: TaskRow[]): Map<string, number> {
  const childrenByParent = new Map<string, TaskRow[]>()
  for (const task of tasks) {
    if (!task.parent_id) continue
    const list = childrenByParent.get(task.parent_id)
    if (list) list.push(task)
    else childrenByParent.set(task.parent_id, [task])
  }

  const byId = new Map(tasks.map((task) => [task.id, task]))
  const cache = new Map<string, number>()
  const visiting = new Set<string>()

  const resolve = (taskId: string): number => {
    const cached = cache.get(taskId)
    if (cached !== undefined) return cached
    const task = byId.get(taskId)
    if (!task) return 0
    if (visiting.has(taskId)) return task.progress
    visiting.add(taskId)

    const children = childrenByParent.get(taskId) ?? []
    let progress = task.progress
    if (children.length > 0) {
      const sum = children.reduce((total, child) => total + resolve(child.id), 0)
      progress = Math.round(sum / children.length)
    }

    visiting.delete(taskId)
    cache.set(taskId, progress)
    return progress
  }

  for (const task of tasks) resolve(task.id)
  return cache
}

/** Posição da atividade entre as irmãs do mesmo pai. */
export interface SiblingPosition {
  /** Posição entre as irmãs (1 = primeira). */
  current: number
  /** Quantidade de irmãs (o próprio grupo). */
  total: number
}

/**
 * Posição atual da atividade entre as irmãs.
 *
 * A posição vem da ordem em que as atividades estão (campo `position`), e
 * não da ordem de criação: por isso ela acompanha o "Subir"/"Descer" e o
 * número exibido no quadro.
 */
export function siblingPosition(tasks: TaskRow[], taskId: string): SiblingPosition | null {
  const task = tasks.find((item) => item.id === taskId)
  if (!task) return null
  const siblings = getChildren(tasks, task.parent_id ?? null)
  const index = siblings.findIndex((item) => item.id === taskId)
  if (index < 0) return null
  return { current: index + 1, total: siblings.length }
}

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

/** Como tratar as subtarefas ao excluir uma atividade. */
export type TaskDeletionMode = 'cascade' | 'promote'

export interface TaskDeletionPlan {
  /** Atividades que serão excluidas (pai e, no modo cascade, toda a descendência). */
  removedIds: string[]
  /** Atividades que mudaram de nível e precisam ser gravadas. */
  changed: TaskRow[]
  /** Atividades que subiram de nível (filhas que viram irmãs do pai excluído). */
  promotedIds: string[]
  /** Lista final de atividades após a operação. */
  tasks: TaskRow[]
  /** Quantidade de subtarefas (descendentes) afetadas pela exclusão. */
  descendantsCount: number
}

/**
 * Planeja a exclusão de atividades.
 *
 * - `cascade`: exclui a atividade e toda a sua descendência (comportamento atual).
 * - `promote`: exclui apenas a atividade; as filhas sobem um nível e passam a ser
 *   irmãs da atividade excluída, preservando a ordem e a própria hierarquia interna.
 */
export function planTaskDeletion(tasks: TaskRow[], targetIds: string[], mode: TaskDeletionMode): TaskDeletionPlan {
  const targets = new Set(targetIds)
  const subtree = collectSubtreeIds(tasks, targetIds)
  const descendants = [...subtree].filter((id) => !targets.has(id))
  const removedIds = mode === 'cascade' ? [...subtree] : [...targetIds]
  const removedSet = new Set(removedIds)

  const childrenByParent = new Map<string, string[]>()
  for (const task of tasks) {
    if (!task.parent_id) continue
    const list = childrenByParent.get(task.parent_id)
    if (list) list.push(task.id)
    else childrenByParent.set(task.parent_id, [task.id])
  }

  const next = tasks.filter((task) => !removedSet.has(task.id)).map((task) => ({ ...task }))
  const byId = new Map(next.map((task) => [task.id, task]))
  const originalById = new Map(tasks.map((task) => [task.id, task]))
  const promotedIds: string[] = []

  if (mode === 'promote') {
    // Cada filha de uma atividade excluída sobe para o nível que a mãe ocupava.
    const newParentByChild = new Map<string, string | null>()


    const affectedParents = new Set<string | null>()
    for (const targetId of targets) {
      const target = originalById.get(targetId)
      if (!target) continue
      const newParent = target.parent_id ?? null
      affectedParents.add(newParent)
      for (const childId of childrenByParent.get(targetId) ?? []) {
        if (removedSet.has(childId)) continue
        newParentByChild.set(childId, newParent)
      }
    }

    for (const parentId of affectedParents) {
      const siblings = tasks
        .filter((task) => (task.parent_id ?? null) === parentId)
        .sort((a, b) => a.position - b.position || a.created_at.localeCompare(b.created_at))

      const order: string[] = []
      for (const sibling of siblings) {
        if (removedSet.has(sibling.id)) {
          // As filhas da atividade excluída ocupam o lugar dela na ordenação.
          for (const childId of childrenByParent.get(sibling.id) ?? []) {
            if (removedSet.has(childId)) continue
            order.push(childId)
          }
        } else {
          order.push(sibling.id)
        }
      }

      order.forEach((id, index) => {
        const task = byId.get(id)
        if (!task) return
        const newParent = newParentByChild.get(id)
        if (newParent !== undefined) {
          // O grupo é independente da hierarquia: as filhas mantêm o próprio grupo.
          task.parent_id = newParent
          promotedIds.push(id)
        }
        task.position = index
      })
    }
  }

  const changed = next.filter((task) => {
    const original = originalById.get(task.id)
    if (!original) return false
    return original.parent_id !== task.parent_id || original.position !== task.position
  })

  return { removedIds, changed, promotedIds, tasks: next, descendantsCount: descendants.length }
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

export interface ReparentInput {
  id: string
  parentId: string | null
}

/**
 * Move uma atividade para outro pai (ou para o nível raiz).
 * Usado pelo seletor "Atividade pai" do diálogo de atividade.
 * - A atividade é colocada no fim da lista do novo pai.
 * - Os antigos irmãos são reordenados para não sobrar buracos nas posições.
 * - Subsubtarefas acompanham a atividade: a hierarquia interna é preservada.
 */
export function applyReparentTask(allTasks: TaskRow[], input: ReparentInput): TaskMutationResult {
  const before = new Map(allTasks.map((task) => [task.id, task]))
  const tasks = allTasks.map((task) => ({ ...task }))
  const task = tasks.find((item) => item.id === input.id)
  if (!task) return { ok: false, message: 'Atividade não encontrada.' }

  const newParentId = input.parentId ?? null
  if (newParentId === task.id) {
    return { ok: false, message: 'Não é possível mover uma atividade para dentro dela mesma.' }
  }
  if (newParentId && isDescendantOf(tasks, newParentId, task.id)) {
    return { ok: false, message: 'Não é possível mover uma atividade para dentro de uma de suas subtarefas.' }
  }
  if (newParentId) {
    const newParent = tasks.find((item) => item.id === newParentId)
    if (!newParent) return { ok: false, message: 'Atividade de destino não encontrada.' }
    if (newParent.is_milestone) return { ok: false, message: 'Marcos não podem receber subtarefas.' }
    // A hierarquia tem dois níveis: só uma atividade de raiz recebe subtarefas.
    if (newParent.parent_id) {
      return { ok: false, message: 'Subtarefas não podem receber subtarefas: escolha uma atividade de nível raiz.' }
    }
  }
  if ((task.parent_id ?? null) === newParentId) {
    return { ok: true, tasks: allTasks, changed: [] }
  }

  const oldParentId = task.parent_id ?? null
  // Posição calculada antes da troca de pai (a atividade ainda não conta como filha).
  const position = nextPosition(tasks, newParentId)
  task.parent_id = newParentId
  task.position = position

  // Reordena os antigos irmãos para fechar o vazio deixado pela atividade.
  sortSiblings(tasks, oldParentId).forEach((item, index) => {
    item.position = index
  })

  const changed = tasks.filter((item) => {
    const original = before.get(item.id)
    return !original || original.parent_id !== item.parent_id || original.position !== item.position
  })
  return { ok: true, tasks, changed }
}

export interface ParentCandidate {
  id: string
  name: string
  /** Nível na hierarquia (0 = tarefa raiz). */
  depth: number
  isMilestone: boolean
}

/**
 * Lista as atividades que podem receber a atividade informada como pai.
 * Exclui a própria atividade e toda a sua descendência (evita criar ciclos).
 *
 * Só atividades de nível raiz entram na lista: a hierarquia tem dois níveis
 * (atividade -> subtarefa). Uma subtarefa não pode virar pai de outra, senão o
 * quadro passaria a exibir um terceiro nível que a interface não sabe tratar.
 */
export function listParentCandidates(tasks: TaskRow[], taskId: string | null): ParentCandidate[] {
  const excluded = taskId ? collectSubtreeIds(tasks, [taskId]) : new Set<string>()
  const roots = tasks
    .filter((task) => !task.parent_id)
    .sort((a, b) => a.position - b.position || a.created_at.localeCompare(b.created_at))

  const result: ParentCandidate[] = []
  for (const task of roots) {
    if (excluded.has(task.id)) continue
    result.push({ id: task.id, name: task.name, depth: 0, isMilestone: task.is_milestone })
  }
  return result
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

export interface PeriodChange {
  /** Atividades alteradas (para gravar). */
  changed: TaskRow[]
}

/**
 * Move uma atividade no tempo.
 *
 * - atividade sem filhos: o próprio período é deslocado;
 * - atividade com filhos: a subárvore inteira desliza, preservando os
 *   intervalos internos (a linha da tarefa continua envolvendo as subtarefas).
 */
export function applyMovePeriod(
  allTasks: TaskRow[],
  taskId: string,
  newStart: string,
  newEnd: string,
): PeriodChange {
  const task = allTasks.find((item) => item.id === taskId)
  if (!task) return { changed: [] }

  const ranges = computeEffectiveRanges(allTasks)
  const current = ranges.get(taskId)
  if (!current || !current.start) return { changed: [] }

  // O deslocamento preserva a duracao: usa o fim quando ele existe.
  const days = current.end ? differenceInDays(newEnd, current.end) : differenceInDays(newStart, current.start)
  const subtree = [...collectSubtreeIds(allTasks, [taskId])]
  const changed: TaskRow[] = []

  for (const id of subtree) {
    const original = allTasks.find((item) => item.id === id)
    if (!original) continue
    const next: TaskRow = { ...original }
    if (original.start_date) next.start_date = addDaysISO(original.start_date, days)
    if (original.end_date) next.end_date = addDaysISO(original.end_date, days)
    if (next.start_date !== original.start_date || next.end_date !== original.end_date) {
      changed.push(next)
    }
  }

  return { changed }
}

/** Qual das pontas do período é movida. */
export type PeriodEdge = 'start' | 'end'

/**
 * Move uma das pontas do período efetivo de uma atividade.
 *
 * A borda da barra pertence a quem a define: a própria atividade ou uma
 * das suas descendentes (a que começa primeiro, ou a que termina por
 * último). Só essa borda se move — a outra ponta do período fica como
 * estava, e as atividades que não a definem não se mexem.
 *
 * Quando a borda é de uma descendente (a atividade começa antes dos
 * filhos), mover a borda também move a atividade dona, para que a barra
 * continue mostrando o período pedido. E a ponta nunca passa da outra
 * ponta de quem a define: a atividade dona continua com um período
 * coerente.
 */
export function applyAdjustEdgePeriod(
  allTasks: TaskRow[],
  taskId: string,
  edge: PeriodEdge,
  date: string,
): PeriodChange {
  const range = computeEffectiveRanges(allTasks).get(taskId)
  if (!range || !range.start || !range.end) return { changed: [] }
  const subtree = collectSubtreeIds(allTasks, [taskId])
  const members = allTasks.filter((task) => subtree.has(task.id))
  const edgeDate = edge === 'start' ? range.start : range.end
  // Quem segura a borda: as atividades da subárvore cuja data de borda é a
  // própria borda do período efetivo.
  const owners = members.filter(
    (task) => (edge === 'start' ? task.start_date : task.end_date) === edgeDate,
  )
  if (owners.length === 0) return { changed: [] }
  // A borda não passa da próxima atividade da subárvore (a que está logo
  // depois dela): o período efetivo do grupo é a união dos períodos.
  const others = members.filter(
    (task) => !owners.includes(task) && (edge === 'start' ? task.start_date : task.end_date),
  )
  let target = date
  if (edge === 'start') {
    const next = others
      .map((task) => task.start_date)
      .filter((value): value is string => Boolean(value))
      .sort()
    if (next.length > 0 && target > next[0]) target = next[0]
  } else {
    const next = others
      .map((task) => task.end_date)
      .filter((value): value is string => Boolean(value))
      .sort()
    .reverse()
    if (next.length > 0 && target < next[0]) target = next[0]
  }
  const changed: TaskRow[] = []
  for (const owner of owners) {
    const next: TaskRow = { ...owner }
    if (edge === 'start') {
      if (!owner.start_date) continue
      if (owner.is_milestone) {
        // O marco tem uma data só: as duas pontas andam juntas.
        next.start_date = target
        next.end_date = target
      } else {
        // A ponta não passa da outra ponta de quem a define.
        const limit = owner.end_date && owner.end_date < target ? owner.end_date : target
        next.start_date = limit
      }
    } else {
      if (!owner.end_date) continue
      if (owner.is_milestone) {
        // O marco tem uma data só: as duas pontas andam juntas.
        next.start_date = target
        next.end_date = target
      } else {
        const limit = owner.start_date && owner.start_date > target ? owner.start_date : target
        next.end_date = limit
      }
    }
    if (next.start_date === owner.start_date && next.end_date === owner.end_date) continue
    changed.push(next)
  }
  return { changed }
}

/**
 * Redimensiona a atividade: o período próprio passa a ser o informado.
 * O período efetivo continua sendo a união com as subtarefas.
 */
export function applyResizePeriod(
  allTasks: TaskRow[],
  taskId: string,
  newStart: string,
  newEnd: string,
): PeriodChange {
  const task = allTasks.find((item) => item.id === taskId)
  if (!task) return { changed: [] }

  const start = newStart < newEnd ? newStart : newEnd
  const end = newStart < newEnd ? newEnd : newStart
  const next: TaskRow = {
    ...task,
    start_date: start,
    end_date: task.is_milestone ? start : end,
  }
  if (next.start_date === task.start_date && next.end_date === task.end_date) return { changed: [] }
  return { changed: [next] }
}

/** Diferença em dias entre duas datas (b - a). */
export function differenceInDays(later: string, earlier: string): number {
  const toIndex = (value: string) => {
    const [year, month, day] = value.split('-').map(Number)
    return Math.floor(Date.UTC(year, month - 1, day) / 86400000)
  }
  return toIndex(later) - toIndex(earlier)
}
