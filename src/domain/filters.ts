import type { TaskRow } from '@/types/domain'
import { labelKey, splitNames } from './labels'

/**
 * Filtros de setor e responsavel do quadro.
 *
 * O setor pertence a ATIVIDADE (a tarefa de raiz): ele vale para a atividade
 * inteira, tarefa e subtarefas. O responsavel pertence a cada atividade: cada
 * subtarefa tem o seu. Por isso o filtro de setor olha o setor da raiz e o
 * de responsavel olha o proprio nome da atividade.
 *
 * Com os dois filtros marcados, a atividade precisa atender aos dois: e a
 * atividade que responde e a que tem o setor escolhido E o responsavel
 * escolhido.
 *
 * A lista de opcoes de um filtro e recortada pela escolha do outro: com um
 * setor marcado, so ficam os responsaveis da atividade que tem aquele setor
 * (e vice-versa). E essa convivencia que da origem ao vinculo
 * setor <-> responsavel.
 */

/** Escolhas dos dois filtros. */
export interface LabelFilter {
  /** Setores marcados. */
  sectors: string[]
  /** Responsaveis marcados. */
  responsibles: string[]
}

/** Filtro vazio (nada marcado). */
export const EMPTY_LABEL_FILTER: LabelFilter = { sectors: [], responsibles: [] }

/** Nomes cadastrados no cronograma, por campo. */
export interface LabelOptions {
  sectors: string[]
  responsibles: string[]
}

/**
 * As atividades do cronograma: a tarefa de raiz e as suas subtarefas.
 *
 * O contexto guarda, de cada tarefa, a atividade a que pertence — e e por
 * ele que o setor (da raiz) alcança a atividade inteira.
 */
export interface LabelContext {
  /** Atividade (id da raiz) de cada tarefa. */
  rootOf: Map<string, string>
  /** Tarefas de cada atividade (a raiz e as subtarefas). */
  membersOf: Map<string, TaskRow[]>
  /** Tarefas por id. */
  taskById: Map<string, TaskRow>
  /** Pai de cada tarefa (null quando e a raiz). */
  parentOf: Map<string, string | null>
}

/** O filtro esta sem marcacao? */
export function isEmptyFilter(filter: LabelFilter): boolean {
  return filter.sectors.length === 0 && filter.responsibles.length === 0
}

/** Monta o contexto das atividades (raiz + subtarefas). */
export function buildLabelContext(tasks: TaskRow[]): LabelContext {
  const taskById = new Map(tasks.map((task) => [task.id, task]))
  const parentOf = new Map<string, string | null>()
  for (const task of tasks) {
    const parent = task.parent_id && taskById.has(task.parent_id) ? task.parent_id : null
    parentOf.set(task.id, parent)
  }

  const rootOf = new Map<string, string>()
  const membersOf = new Map<string, TaskRow[]>()
  for (const task of tasks) {
    let root = task.id
    let current = parentOf.get(task.id) ?? null
    const guard = new Set<string>()
    while (current && !guard.has(current)) {
      guard.add(current)
      root = current
      current = parentOf.get(current) ?? null
    }
    rootOf.set(task.id, root)
    const members = membersOf.get(root) ?? []
    members.push(task)
    membersOf.set(root, members)
  }

  return { rootOf, membersOf, taskById, parentOf }
}

/**
 * Nomes ja cadastrados no cronograma: as etiquetas usadas pelas atividades.
 * O cadastro e do proprio cronograma - nasce do que as atividades tem.
 */
export function collectLabelOptions(tasks: TaskRow[]): LabelOptions {
  const sectors: string[] = []
  const responsibles: string[] = []
  const sectorKeys = new Set<string>()
  const responsibleKeys = new Set<string>()

  for (const task of tasks) {
    for (const name of splitNames(task.sector_name)) {
      const key = labelKey(name)
      if (sectorKeys.has(key)) continue
      sectorKeys.add(key)
      sectors.push(name)
    }
    for (const name of splitNames(task.responsible_name)) {
      const key = labelKey(name)
      if (responsibleKeys.has(key)) continue
      responsibleKeys.add(key)
      responsibles.push(name)
    }
  }

  const byName = (a: string, b: string) => a.localeCompare(b, 'pt-BR')
  return { sectors: sectors.sort(byName), responsibles: responsibles.sort(byName) }
}

/** Algum dos nomes marcados esta na lista? (sem marcacao, tudo passa.) */
function intersects(names: string[], selected: string[]): boolean {
  if (selected.length === 0) return true
  const keys = new Set(selected.map(labelKey))
  return names.some((name) => keys.has(labelKey(name)))
}

/**
 * A atividade passa pelo filtro? O setor e o da raiz da atividade (vale para
 * a atividade inteira); o responsavel e o da propria atividade.
 */
export function taskMatchesFilter(
  task: TaskRow,
  filter: LabelFilter,
  context?: LabelContext,
): boolean {
  if (isEmptyFilter(filter)) return true
  const ctx = context ?? buildLabelContext([task])
  const rootId = ctx.rootOf.get(task.id) ?? task.id
  const root = ctx.taskById.get(rootId) ?? task
  if (!intersects(splitNames(root.sector_name), filter.sectors)) return false
  if (!intersects(splitNames(task.responsible_name), filter.responsibles)) return false
  return true
}

/**
 * Ids das atividades que o filtro deixa passar (com os pais como contexto,
 * para a arvore do quadro continuar inteira). Sem filtro, null (nada a
 * restringir) - o quadro inteiro continua visivel.
 */
export function visibleTaskIds(tasks: TaskRow[], filter: LabelFilter): Set<string> | null {
  if (isEmptyFilter(filter)) return null
  const ctx = buildLabelContext(tasks)
  const ids = new Set<string>()

  for (const task of tasks) {
    if (!taskMatchesFilter(task, filter, ctx)) continue
    ids.add(task.id)
    // Os pais entram como contexto da atividade que respondeu ao filtro.
    let parent = ctx.parentOf.get(task.id) ?? null
    const guard = new Set<string>()
    while (parent && !guard.has(parent)) {
      guard.add(parent)
      ids.add(parent)
      parent = ctx.parentOf.get(parent) ?? null
    }
  }

  return ids
}

/**
 * Responsaveis que trabalham com um dos setores marcados: sao os das
 * atividades que tem o setor escolhido (a atividade inteira, raiz e
 * subtarefas).
 */
export function relatedResponsibles(tasks: TaskRow[], sectors: string[]): Set<string> {
  const keys = new Set(sectors.map(labelKey))
  const found = new Set<string>()
  if (keys.size === 0) return found
  const ctx = buildLabelContext(tasks)
  for (const [rootId, members] of ctx.membersOf) {
    const root = ctx.taskById.get(rootId)
    if (!root) continue
    if (!intersects(splitNames(root.sector_name), sectors)) continue
    for (const member of members) {
      for (const name of splitNames(member.responsible_name)) {
        found.add(labelKey(name))
      }
    }
  }
  return found
}

/** Setores das atividades que tem um dos responsaveis marcados. */
export function relatedSectors(tasks: TaskRow[], responsibles: string[]): Set<string> {
  const keys = new Set(responsibles.map(labelKey))
  const found = new Set<string>()
  if (keys.size === 0) return found
  const ctx = buildLabelContext(tasks)
  for (const [rootId, members] of ctx.membersOf) {
    const root = ctx.taskById.get(rootId)
    if (!root) continue
    const temResponsavel = members.some((member) =>
      intersects(splitNames(member.responsible_name), responsibles),
    )
    if (!temResponsavel) continue
    for (const name of splitNames(root.sector_name)) {
      found.add(labelKey(name))
    }
  }
  return found
}

/**
 * Grupos (atividades) que precisam ficar abertos por causa do filtro.
 *
 * O setor pertence a atividade inteira: com o filtro de setor, a atividade
 * aparece fechada, como o usuario deixou. O responsavel e de cada
 * subtarefa: quando ele e marcado, o grupo tem de ficar aberto, senao a
 * atividade que respondeu ao filtro ficaria escondida dentro do resumo.
 */
export function groupsToExpand(tasks: TaskRow[], filter: LabelFilter): Set<string> {
  const expand = new Set<string>()
  if (filter.responsibles.length === 0) return expand
  const ctx = buildLabelContext(tasks)
  for (const task of tasks) {
    if (!intersects(splitNames(task.responsible_name), filter.responsibles)) continue
    const rootId = ctx.rootOf.get(task.id) ?? task.id
    // A propria atividade ja aparece: nao ha o que abrir nela.
    if (rootId === task.id) continue
    expand.add(rootId)
  }
  return expand
}

/**
 * Opcoes disponiveis para cada filtro, ja recortadas pela escolha do outro:
 * com setores marcados, a lista de responsaveis traz so quem trabalha com
 * eles. As escolhas ja feitas continuam na lista (para poderem ser desfeitas).
 */
export function availableLabelOptions(tasks: TaskRow[], filter: LabelFilter): LabelOptions {
  const all = collectLabelOptions(tasks)
  const selectedSectors = new Set(filter.sectors.map(labelKey))
  const selectedResponsibles = new Set(filter.responsibles.map(labelKey))

  let sectors = all.sectors
  if (selectedResponsibles.size > 0) {
    const allowed = relatedSectors(tasks, filter.responsibles)
    sectors = all.sectors.filter(
      (name) => allowed.has(labelKey(name)) || selectedSectors.has(labelKey(name)),
    )
  }

  let responsibles = all.responsibles
  if (selectedSectors.size > 0) {
    const allowed = relatedResponsibles(tasks, filter.sectors)
    responsibles = all.responsibles.filter(
      (name) => allowed.has(labelKey(name)) || selectedResponsibles.has(labelKey(name)),
    )
  }

  return { sectors, responsibles }
}
