import type { ILink, ITask } from '@svar-ui/react-gantt'
import { buildBarColorStyle, indexGroups, resolveGroupColor, type BarColorInput } from '@/domain/groups'
import { addDays, parseISODate } from '@/lib/dates'
import type { DependencyRow, DependencyType, GroupRow, TaskRow } from '@/types/domain'
import { buildSvarTasks, LINK_TO_SVAR } from './mapping'

export interface CompositionSource {
  projectId: string
  projectName: string
  color: string | null
  visible: boolean
  tasks: TaskRow[]
  dependencies: DependencyRow[]
  /** Grupos do cronograma de origem: definem a cor das atividades. */
  groups: GroupRow[]
}

export interface CompositionDataset {
  tasks: ITask[]
  links: ILink[]
  colorStyle: string
}

export const COMPOSITION_GROUP_PREFIX = 'group:'
const FALLBACK_COLOR = '#64748b'
const HEX_COLOR = /^#[0-9a-fA-F]{6}$/

export function groupNodeId(projectId: string): string {
  return COMPOSITION_GROUP_PREFIX + projectId
}

export function taskNodeId(projectId: string, taskId: string): string {
  return projectId + ':' + taskId
}

function safeColor(value: string | null | undefined): string | null {
  return value && HEX_COLOR.test(value) ? value : null
}

/**
 * Monta o dataset combinado (somente leitura) para o SVAR:
 * - Cada cronograma visível vira um grupo (tarefa resumo virtual) com a cor de identificação.
 * - Os IDs são prefixados pelo id do cronograma, preservando a identidade das atividades.
 * - Atividades sem grupo próprio herdam a cor do cronograma de origem.
 * - Dependências são mantidas apenas dentro de cada cronograma (nunca entre projetos).
 * - O intervalo temporal é obtido automaticamente pelo SVAR a partir das datas de todos os grupos.
 */
export function buildCompositionDataset(
  sources: CompositionSource[],
  collapsedNodeIds: ReadonlySet<string>,
): CompositionDataset {
  const tasks: ITask[] = []
  const links: ILink[] = []
  const rules: string[] = []

  for (const source of sources) {
    if (!source.visible || source.tasks.length === 0) continue

    const projectColor = safeColor(source.color) ?? FALLBACK_COLOR
    const groupId = groupNodeId(source.projectId)
    const taskIds = new Set(source.tasks.map((task) => task.id))
    const groupsIndex = indexGroups(source.groups)

    const collapsedWithin = new Set(
      source.tasks.filter((task) => collapsedNodeIds.has(taskNodeId(source.projectId, task.id))).map((task) => task.id),
    )
    const mapped = buildSvarTasks(source.tasks, collapsedWithin)

    let minStart: string | null = null
    let maxEnd: string | null = null
    const bars: BarColorInput[] = []
    for (const task of source.tasks) {
      if (task.start_date && (!minStart || task.start_date < minStart)) minStart = task.start_date
      const end = task.end_date ?? task.start_date
      if (end && (!maxEnd || end > maxEnd)) maxEnd = end

      // A cor vem do grupo da atividade; sem grupo, vale a cor do cronograma.
      bars.push({
        nodeId: taskNodeId(source.projectId, task.id),
        color: resolveGroupColor(task.group_id, groupsIndex) ?? projectColor,
        isMilestone: task.is_milestone,
      })
    }
    rules.push(buildBarColorStyle(bars))

    // Grupo do cronograma (vem antes dos filhos para manter a ordem de apresentação).
    tasks.push({
      id: groupId,
      text: source.projectName,
      type: 'summary',
      open: !collapsedNodeIds.has(groupId),
      start: minStart ? parseISODate(minStart) : null,
      end: maxEnd ? addDays(parseISODate(maxEnd), 1) : null,
    })
    rules.push(
      '.cg-gantt-host .wx-bar[data-task-id="' + groupId + '"]{background-color:' + projectColor + ';}',
    )

    for (const svarTask of mapped) {
      const originalId = String(svarTask.id)
      const hasParent = svarTask.parent !== undefined && svarTask.parent !== null
      tasks.push({
        ...svarTask,
        id: taskNodeId(source.projectId, originalId),
        parent: hasParent ? taskNodeId(source.projectId, String(svarTask.parent)) : groupId,
      })
    }

    for (const dep of source.dependencies) {
      if (!taskIds.has(dep.predecessor_id) || !taskIds.has(dep.successor_id)) continue
      const depType = (dep.type as DependencyType) in LINK_TO_SVAR ? (dep.type as DependencyType) : 'FS'
      links.push({
        id: source.projectId + ':' + dep.id,
        source: taskNodeId(source.projectId, dep.predecessor_id),
        target: taskNodeId(source.projectId, dep.successor_id),
        type: LINK_TO_SVAR[depType],
      })
    }
  }

  return { tasks, links, colorStyle: rules.join('') }
}
