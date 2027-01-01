import assert from 'node:assert/strict'
import {
  buildCompositionDataset,
  compositionGroupId,
  compositionSourceTasks,
  compositionParentIds,
  compositionTaskId,
} from '../src/features/compositions/board/compositionDataset'
import { applyAdjustEdgePeriod, applyIndentTask, applyMovePeriod, applyMoveTask, applyReparentTask, applyResizePeriod, collectSubtreeIds, computeEffectiveProgress, computeEffectiveRanges, listParentCandidates, nextPosition, planTaskDeletion, siblingPosition, sortTasksParentsFirst } from '../src/domain/tasks'
import { NEUTRAL_TASK_COLOR } from '../src/domain/colors'
import {
  alignDatesToPredecessors,
  buildDependencyChain,
  detectDependencyDateConflicts,
  groupDependencyCandidates,
  hasDependency,
  listPredecessorCandidates,
  wouldCreateDependencyCycle,
} from '../src/domain/dependencies'
import { displayNames, joinNames, normalizeNames, splitNames } from '../src/domain/labels'
import {
  availableLabelOptions,
  buildLabelContext,
  collectLabelOptions,
  relatedResponsibles,
  relatedSectors,
  taskMatchesFilter,
  visibleTaskIds,
} from '../src/domain/filters'
import { executionStatus } from '../src/domain/taskStatus'
import {
  addDays,
  addDaysISO,
  formatISODate,
  parseISODate,
  todayISO,
} from '../src/lib/dates'
import {
  TIMELINE_RIGHT_PADDING,
  buildActivityNumbers,
  buildDependencyView,
  buildTimelineRows,
  buildTimelineScale,
  buildTimelineSlots,
  buildVisibleRepresentatives,
  calendarWeekOf,
  calendarWeeksOfMonth,
  cameraBetween,
  dayOfWeek,
  fitTimelineRows,
  lightenColor,
  routeDependencyPaths,
  rowsInWindow,
  timelineCamera,
  weekWindowForColumn,
  xInCamera,
  xInCameraRaw,
  xOfDate,
  xOfEnd,
  type DependencyRouteBar,
  type DependencyRouteRequest,
} from '../src/domain/timeline'
import type { DependencyRow, TaskRow } from '../src/types/domain'

let passed = 0
function check(name: string, fn: () => void) {
  try {
    fn()
    passed += 1
  } catch (err) {
    console.error('FALHOU: ' + name)
    throw err
  }
}

const baseTask = (over: Partial<TaskRow>): TaskRow => ({
  id: 'x',
  project_id: 'p',
  parent_id: null,
  name: 'T',
  description: '',
  start_date: '2026-01-05',
  end_date: '2026-01-10',
  progress: 0,
  color: null,
  position: 0,
  is_milestone: false,
  responsible_name: null,
  sector_name: null,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
  ...over,
})

// ---------- Datas ----------
check('datas: utilitários sem fuso', () => {
  assert.equal(formatISODate(addDays(parseISODate('2026-01-31'), 1)), '2026-02-01')
  assert.equal(addDaysISO('2026-03-01', -1), '2026-02-28')
  assert.equal(todayISO().length, 10)
})

// ---------- Mapeamento de tarefas ----------
const tasks: TaskRow[] = [
  baseTask({ id: 'p1', name: 'Fase 1', position: 0, start_date: '2026-01-01', end_date: '2026-01-02' }),
  baseTask({ id: 't1', parent_id: 'p1', name: 'Tarefa 1', position: 0, start_date: '2026-01-05', end_date: '2026-01-09', progress: 40, color: '#16a34a' }),
  baseTask({ id: 't2', parent_id: 'p1', name: 'Tarefa 2', position: 1, start_date: '2026-01-12', end_date: '2026-01-15' }),
  baseTask({ id: 'm1', parent_id: 'p1', name: 'Marco', position: 2, start_date: '2026-01-20', end_date: '2026-01-20', is_milestone: true }),
  baseTask({ id: 'r1', name: 'Raiz', position: 1, start_date: '2026-02-01', end_date: '2026-02-03', progress: 100 }),
]

check('linha do tempo: a composição tem tres degraus (cronograma, tarefa, subtarefa)', () => {
  const deep: TaskRow[] = [
    baseTask({ id: 'g', name: 'Cronograma', start_date: '2026-02-01', end_date: '2026-02-20', color: '#2563eb' }),
    baseTask({ id: 'a', parent_id: 'g', name: 'Tarefa', start_date: '2026-02-02', end_date: '2026-02-10', color: '#dc2626' }),
    baseTask({ id: 's', parent_id: 'a', name: 'Subtarefa', start_date: '2026-02-03', end_date: '2026-02-04' }),
  ]
  const rows = buildTimelineRows(deep, new Set(), undefined, { taskDepth: 1 })
  assert.equal(rows.length, 3)
  // O cronograma abre a linha e a tarefa dele vem logo abaixo.
  assert.equal(rows[0].depth, 0)
  assert.equal(rows[0].kind, 'task')
  assert.equal(rows[0].color, '#2563eb')
  assert.equal(rows[1].depth, 1)
  assert.equal(rows[1].kind, 'task')
  assert.equal(rows[1].color, '#dc2626')
  // A subtarefa e a linha fina, com o tom claro da tarefa acima.
  assert.equal(rows[2].depth, 2)
  assert.equal(rows[2].kind, 'subtask')
  assert.equal(rows[2].color, lightenColor('#dc2626'))
  // Com a tarefa recolhida, as subtarefas ficam de fora.
  const closed = buildTimelineRows(deep, new Set(['a']), undefined, { taskDepth: 1 })
  assert.equal(closed.length, 2)
  assert.equal(closed.some((row) => row.id === 's'), false)
})

// ---------- Movimentação / indentação / hierarquia ----------
check('movimentação: antes, subir, mover para outro pai, rejeitar descendente e marco', () => {
  let r = applyMoveTask(tasks, { id: 'r1', target: 't2', mode: 'before' })
  assert.ok(r.ok)
  if (r.ok) {
    const moved = r.tasks.find((t) => t.id === 'r1')!
    assert.equal(moved.parent_id, 'p1')
    assert.equal(moved.position, 1)
    assert.equal(r.tasks.find((t) => t.id === 't2')!.position, 2)
  }
  r = applyMoveTask(tasks, { id: 't2', target: 't1', mode: 'before' })
  assert.ok(r.ok && r.changed.length > 0)
  r = applyMoveTask(tasks, { id: 't2', target: 'p1', mode: 'up' })
  assert.ok(r.ok)
  assert.equal(applyMoveTask(tasks, { id: 'r1', target: 'm1', mode: 'child' }).ok, false)
  assert.equal(applyMoveTask(tasks, { id: 'p1', target: 't1', mode: 'child' }).ok, false)
  r = applyMoveTask(tasks, { id: 't2', target: 'p1', mode: 'after' })
  assert.ok(r.ok)
  if (r.ok) {
    assert.equal(r.tasks.find((t) => t.id === 't2')!.parent_id, null)
    const p1Children = r.tasks.filter((t) => t.parent_id === 'p1').sort((a, b) => a.position - b.position).map((t) => t.id)
    assert.deepEqual(p1Children, ['t1', 'm1'])
  }
})

check('indentação: indentar e desindentar mantendo posições', () => {
  let r = applyIndentTask(tasks, { id: 't2', mode: true })
  assert.ok(r.ok)
  if (r.ok) assert.equal(r.tasks.find((t) => t.id === 't2')!.parent_id, 't1')
  assert.equal(applyIndentTask(tasks, { id: 't1', mode: true }).ok, false)
  r = applyIndentTask(tasks, { id: 't1', mode: false })
  assert.ok(r.ok)
  if (r.ok) {
    assert.equal(r.tasks.find((t) => t.id === 't1')!.parent_id, null)
    const roots = r.tasks.filter((t) => t.parent_id === null).sort((a, b) => a.position - b.position).map((t) => t.id)
    assert.deepEqual(roots, ['p1', 't1', 'r1'])
  }
})

check('rollup: resumo preserva o período próprio e expande para os filhos', () => {
  const parent = baseTask({ id: 'rp', name: 'Atividade', start_date: '2026-10-26', end_date: '2027-01-15' })
  const child = baseTask({ id: 'rc', parent_id: 'rp', name: 'Subtarefa', start_date: '2026-10-26', end_date: '2026-10-30' })
  const rollupTasks = [parent, child]

  const ranges = computeEffectiveRanges(rollupTasks)
  assert.deepEqual(ranges.get('rp'), { start: '2026-10-26', end: '2027-01-15' })
  assert.deepEqual(ranges.get('rc'), { start: '2026-10-26', end: '2026-10-30' })

  // O resumo mantém o prazo do pai e não encurta para o da subtarefa.
  const rows = buildTimelineRows(rollupTasks, new Set())
  const parentRow = rows.find((row) => row.id === 'rp')!
  assert.equal(parentRow.kind, 'task')
  assert.equal(parentRow.start, '2026-10-26')
  assert.equal(parentRow.end, '2027-01-15')

  // Quando a subtarefa ultrapassa o prazo do pai, o resumo se expande.
  const wider = [parent, baseTask({ id: 'rc', parent_id: 'rp', name: 'Subtarefa', start_date: '2026-10-26', end_date: '2027-03-01' })]
  const widerRanges = computeEffectiveRanges(wider)
  assert.deepEqual(widerRanges.get('rp'), { start: '2026-10-26', end: '2027-03-01' })

  // Ao remover a subtarefa, o resumo volta ao período originalmente informado.
  const alone = computeEffectiveRanges([parent])
  assert.deepEqual(alone.get('rp'), { start: '2026-10-26', end: '2027-01-15' })
})

check('hierarquia: subárvore, próxima posição e ordenação pais-primeiro', () => {
  assert.deepEqual([...collectSubtreeIds(tasks, ['p1'])].sort(), ['m1', 'p1', 't1', 't2'])
  assert.equal(nextPosition(tasks, 'p1'), 3)
  assert.equal(nextPosition(tasks, null), 2)
  const sorted = sortTasksParentsFirst([tasks[1], tasks[0], tasks[4]])
  assert.ok(sorted.findIndex((t) => t.id === 'p1') < sorted.findIndex((t) => t.id === 't1'))
  assert.equal(sorted.length, 3)
})

check('exclusão: cascata apaga a subárvore e promoção sobe as subtarefas', () => {
  const cascade = planTaskDeletion(tasks, ['p1'], 'cascade')
  assert.deepEqual([...cascade.removedIds].sort(), ['m1', 'p1', 't1', 't2'])
  assert.equal(cascade.descendantsCount, 3)
  assert.equal(cascade.tasks.length, 1)
  assert.deepEqual(cascade.promotedIds, [])
  assert.deepEqual(cascade.changed, [])

  const promote = planTaskDeletion(tasks, ['p1'], 'promote')
  assert.deepEqual([...promote.removedIds].sort(), ['p1'])
  assert.equal(promote.descendantsCount, 3)
  assert.equal(promote.tasks.length, 4)
  assert.deepEqual([...promote.promotedIds].sort(), ['m1', 't1', 't2'])
  // As filhas ocupam o lugar do pai na ordenação do nível raiz.
  const roots = promote.tasks
    .filter((t) => t.parent_id === null)
    .sort((a, b) => a.position - b.position)
    .map((t) => t.id)
  assert.deepEqual(roots, ['t1', 't2', 'm1', 'r1'])
  assert.equal(promote.tasks.find((t) => t.id === 'r1')!.position, 3)
  // Todas as promovidas precisam ser gravadas.
  assert.equal(promote.changed.length, 4)
})

check('exclusão: promoção respeita a hierarquia interna e sobe apenas um nível', () => {
  const nested: TaskRow[] = [
    baseTask({ id: 'g1', name: 'Grupo', position: 0 }),
    baseTask({ id: 'g1a', parent_id: 'g1', name: 'A', position: 0 }),
    baseTask({ id: 'g1b', parent_id: 'g1a', name: 'B', position: 0 }),
  ]

  // Excluir o grupo: a filha sobe para a raiz e o neto continua ligado a ela.
  const plan = planTaskDeletion(nested, ['g1'], 'promote')
  assert.deepEqual(plan.removedIds, ['g1'])
  assert.equal(plan.descendantsCount, 2)
  assert.equal(plan.tasks.find((t) => t.id === 'g1a')!.parent_id, null)
  assert.equal(plan.tasks.find((t) => t.id === 'g1b')!.parent_id, 'g1a')
  assert.deepEqual(plan.promotedIds, ['g1a'])

  // Excluir uma subtarefa: o filho dela assume o lugar entre os irmãos.
  const plan2 = planTaskDeletion(nested, ['g1a'], 'promote')
  assert.deepEqual(plan2.removedIds, ['g1a'])
  assert.equal(plan2.tasks.find((t) => t.id === 'g1b')!.parent_id, 'g1')
  assert.equal(plan2.tasks.find((t) => t.id === 'g1b')!.position, 0)
  assert.deepEqual(plan2.promotedIds, ['g1b'])
})

check('hierarquia: mover para outro pai, para a raiz e rejeitar ciclos e marcos', () => {
  let r = applyReparentTask(tasks, { id: 't2', parentId: null })
  assert.ok(r.ok)
  if (r.ok) {
    assert.equal(r.tasks.find((t) => t.id === 't2')!.parent_id, null)
    // Os antigos irmãos fecham a posição deixada em aberto.
    const p1Children = r.tasks.filter((t) => t.parent_id === 'p1').sort((a, b) => a.position - b.position).map((t) => t.id)
    assert.deepEqual(p1Children, ['t1', 'm1'])
    assert.equal(r.tasks.find((t) => t.id === 'm1')!.position, 1)
  }

  // Só atividades de nível raiz recebem subtarefas.
  const underSubtask = applyReparentTask(tasks, { id: 'r1', parentId: 't1' })
  assert.equal(underSubtask.ok, false)
  if (!underSubtask.ok) assert.match(underSubtask.message, /não podem receber subtarefas/)

  r = applyReparentTask(tasks, { id: 'r1', parentId: 'p1' })
  assert.ok(r.ok)
  if (r.ok) {
    assert.equal(r.tasks.find((t) => t.id === 'r1')!.parent_id, 'p1')
    assert.equal(r.tasks.find((t) => t.id === 'r1')!.position, 3)
  }

  // Rejeições: a própria atividade, um descendente, um marco e um pai inexistente.
  assert.equal(applyReparentTask(tasks, { id: 'p1', parentId: 'p1' }).ok, false)
  assert.equal(applyReparentTask(tasks, { id: 'p1', parentId: 't1' }).ok, false)
  assert.equal(applyReparentTask(tasks, { id: 't2', parentId: 'm1' }).ok, false)
  assert.equal(applyReparentTask(tasks, { id: 't2', parentId: 'nao-existe' }).ok, false)

  // Mover sem mudança não produz alterações.
  const unchanged = applyReparentTask(tasks, { id: 't2', parentId: 'p1' })
  assert.ok(unchanged.ok)
  if (unchanged.ok) assert.deepEqual(unchanged.changed, [])
})

check('hierarquia: candidatos a pai são apenas as atividades de raiz', () => {
  const all = listParentCandidates(tasks, null)
  assert.deepEqual(all.map((c) => c.id), ['p1', 'r1'])
  assert.deepEqual(all.map((c) => c.depth), [0, 0])

  // Exclui a atividade editada e tudo que está abaixo dela.
  const withoutP1 = listParentCandidates(tasks, 'p1')
  assert.deepEqual(withoutP1.map((c) => c.id), ['r1'])

  const withoutT1 = listParentCandidates(tasks, 't1')
  assert.deepEqual(withoutT1.map((c) => c.id), ['p1', 'r1'])
})

check('hierarquia: a subtarefa não recebe subtarefa (dois níveis)', () => {
  const nested: TaskRow[] = [
    baseTask({ id: 'g', name: 'Grupo', position: 0 }),
    baseTask({ id: 's1', parent_id: 'g', name: 'Subtarefa', position: 0 }),
    baseTask({
      id: 's2',
      parent_id: 's1',
      name: 'Sub-subtarefa',
      position: 0,
      start_date: '2026-02-01',
      end_date: '2026-02-03',
    }),
  ]

  // Movimentar para dentro de uma subtarefa é recusado.
  const r = applyReparentTask(nested, { id: 's2', parentId: 's1' })
  assert.equal(r.ok, false)
  if (!r.ok) assert.match(r.message, /não podem receber subtarefas/)

  // Os candidatos a pai são apenas as atividades de raiz.
  assert.deepEqual(listParentCandidates(nested, null).map((c) => c.id), ['g'])
  assert.deepEqual(listParentCandidates(nested, 's1').map((c) => c.id), ['g'])

  // Uma subtarefa com filho tem período efetivo maior que o próprio: é essa
  // divergência que trava as datas no editor e desalinha modal e quadro.
  const ranges = computeEffectiveRanges(nested)
  assert.deepEqual(ranges.get('s1'), { start: '2026-01-05', end: '2026-02-03' })
})

check('progresso: o chip da tarefa resume o das subtarefas', () => {
  const tree: TaskRow[] = [
    baseTask({ id: 'p', name: 'Tarefa', progress: 100 }),
    baseTask({ id: 'p1', parent_id: 'p', name: 'A', progress: 100 }),
    baseTask({ id: 'p2', parent_id: 'p', name: 'B', progress: 0 }),
    baseTask({ id: 'p3', parent_id: 'p', name: 'C', progress: 50 }),
    baseTask({ id: 's', name: 'Sem filhas', progress: 40 }),
  ]

  const progresses = computeEffectiveProgress(tree)
  // A tarefa com filhas mostra a média do progresso delas (100 + 0 + 50)/3.
  assert.equal(progresses.get('p'), 50)
  assert.equal(progresses.get('p1'), 100)
  assert.equal(progresses.get('p2'), 0)
  assert.equal(progresses.get('p3'), 50)
  // Sem filhas, vale o próprio progresso.
  assert.equal(progresses.get('s'), 40)

  // O quadro usa o progresso efetivo na linha.
  const rows = buildTimelineRows(tree)
  assert.equal(rows[0].progress, 50)
  assert.equal(rows[1].progress, 100)
  assert.equal(rows[4].progress, 40)
})

check('cor: a cor pertence à tarefa e as subtarefas usam o tom claro dela', () => {
  const tree: TaskRow[] = [
    baseTask({ id: 'root', name: 'Tarefa', color: '#16a34a', progress: 100 }),
    baseTask({ id: 'child', parent_id: 'root', name: 'Subtarefa', progress: 40 }),
    baseTask({ id: 'other', parent_id: 'root', name: 'Outra subtarefa', progress: 0 }),
    baseTask({ id: 'sem', name: 'Sem cor', progress: 0 }),
  ]

  const rows = buildTimelineRows(tree)

  // A tarefa raiz define a cor; as subtarefas usam o tom claro dela.
  assert.equal(rows[0].color, '#16a34a')
  assert.equal(rows[1].color, lightenColor('#16a34a'))
  assert.equal(rows[2].color, lightenColor('#16a34a'))
  assert.equal(rows[3].color, NEUTRAL_TASK_COLOR)

  // Cor explícita da atividade tem prioridade.
  const own: TaskRow[] = [baseTask({ id: 'own', name: 'Com cor', color: '#dc2626' })]
  assert.equal(buildTimelineRows(own)[0].color, '#dc2626')
})

check('hierarquia: excluir o pai mantém as filhas, que sobem de nível', () => {
  const grouped: TaskRow[] = [
    baseTask({ id: 'g', name: 'Pai', color: '#16a34a' }),
    baseTask({ id: 'g1', parent_id: 'g', name: 'Especificacao', color: '#16a34a' }),
    baseTask({ id: 'g2', parent_id: 'g', name: 'Homologacao', color: '#0891b2' }),
    baseTask({ id: 'x', name: 'Outra', color: '#64748b' }),
  ]

  // Excluir o pai mantendo as filhas: elas sobem de nível e mantêm a própria cor.
  const plan = planTaskDeletion(grouped, ['g'], 'promote')
  assert.deepEqual(plan.removedIds, ['g'])
  assert.equal(plan.tasks.find((t) => t.id === 'g1')!.parent_id, null)
  assert.equal(plan.tasks.find((t) => t.id === 'g1')!.color, '#16a34a')
  assert.equal(plan.tasks.find((t) => t.id === 'g2')!.color, '#0891b2')

  // Em cascata as filhas somem junto com o pai.
  const cascade = planTaskDeletion(grouped, ['g'], 'cascade')
  assert.deepEqual([...cascade.removedIds].sort(), ['g', 'g1', 'g2'])
})

// ---------- Dependências ----------
const deps: DependencyRow[] = [
  { id: 'd1', project_id: 'p', predecessor_id: 't1', successor_id: 't2', type: 'FS', lag: 0, created_at: '' },
  { id: 'd2', project_id: 'p', predecessor_id: 't2', successor_id: 'm1', type: 'FS', lag: 0, created_at: '' },
]

check('dependências: detecção de duplicidade e ciclos diretos/indiretos', () => {
  assert.equal(hasDependency(deps, 't1', 't2'), true)
  assert.equal(hasDependency(deps, 't2', 't1'), false)
  assert.equal(wouldCreateDependencyCycle(deps, 'm1', 't1'), true)
  assert.equal(wouldCreateDependencyCycle(deps, 't2', 't1'), true)
  assert.equal(wouldCreateDependencyCycle(deps, 't1', 't1'), true)
  assert.equal(wouldCreateDependencyCycle(deps, 't1', 'r1'), false)
})

// ---------- Composições ----------
check('composição: o cronograma vira agrupamento, com namespace, períodos reais e vínculos internos', () => {
  const tasksA: TaskRow[] = [
    baseTask({ id: 'a1', project_id: 'A', name: 'A tarefa 1', start_date: '2026-02-01', end_date: '2026-02-05', color: '#dc2626', sector_name: 'Engenharia' }),
    baseTask({ id: 'a2', project_id: 'A', parent_id: 'a1', name: 'A subtarefa', start_date: '2026-02-02', end_date: '2026-02-03' }),
    baseTask({ id: 'a3', project_id: 'A', name: 'A marco', start_date: '2026-02-10', end_date: '2026-02-10', is_milestone: true }),
  ]
  const depsA: DependencyRow[] = [
    { id: 'dA', project_id: 'A', predecessor_id: 'a2', successor_id: 'a3', type: 'FS', lag: 0, created_at: '' },
  ]
  const tasksB: TaskRow[] = [baseTask({ id: 'b1', project_id: 'B', name: 'B tarefa', start_date: '2026-01-20', end_date: '2026-01-25' })]
  const sources = [
    { projectId: 'A', projectName: 'Projeto A', color: '#2563eb', visible: true, tasks: tasksA, dependencies: depsA },
    { projectId: 'B', projectName: 'Projeto B', color: '#16a34a', visible: true, tasks: tasksB, dependencies: [] },
    { projectId: 'C', projectName: 'Projeto C', color: '#d97706', visible: false, tasks: [baseTask({ id: 'c1', project_id: 'C' })], dependencies: [] },
    { projectId: 'D', projectName: 'Vazio', color: '#7c3aed', visible: true, tasks: [], dependencies: [] },
  ]
  const ds = buildCompositionDataset(sources)

  // O cronograma vira um agrupamento e as atividades ficam sob ele.
  assert.equal(ds.tasks.length, 6)
  const ids = ds.tasks.map((t) => String(t.id))
  assert.ok(ids.indexOf(compositionGroupId('A')) < ids.indexOf(compositionTaskId('A', 'a1')))
  assert.ok(ids.indexOf(compositionTaskId('A', 'a3')) < ids.indexOf(compositionGroupId('B')))
  // Cronograma invisível ou vazio não entra no quadro.
  assert.ok(!ds.tasks.some((t) => t.id === compositionGroupId('C')))
  assert.ok(!ds.tasks.some((t) => t.id === compositionGroupId('D')))

  // A hierarquia do cronograma é preservada, com o namespace por cronograma.
  const a1 = ds.tasks.find((t) => t.id === compositionTaskId('A', 'a1'))!
  assert.equal(a1.parent_id, compositionGroupId('A'))
  const a2 = ds.tasks.find((t) => t.id === compositionTaskId('A', 'a2'))!
  assert.equal(a2.parent_id, compositionTaskId('A', 'a1'))

  // Os períodos são os mesmos do cronograma: nada é esticado até a borda
  // da semana, e a composição mostra a data real de cada atividade.
  assert.equal(a2.start_date, '2026-02-02')
  assert.equal(a2.end_date, '2026-02-03')
  assert.equal(a1.start_date, '2026-02-01')
  assert.equal(a1.end_date, '2026-02-05')
  const groupA = ds.tasks.find((t) => t.id === compositionGroupId('A'))!
  assert.equal(groupA.color, '#2563eb')
  assert.equal(groupA.start_date, '2026-02-01')
  assert.equal(groupA.end_date, '2026-02-10')

  // A folha de caderno e a da atividade de origem: o id prefixado da
  // composicao leva ate a atividade do cronograma, com os seus dados.
  const origin = compositionSourceTasks(sources)
  assert.equal(origin.get(compositionTaskId('A', 'a2'))?.name, 'A subtarefa')
  assert.equal(origin.get(compositionTaskId('A', 'a1'))?.sector_name, 'Engenharia')
  assert.equal(origin.get(compositionTaskId('B', 'b1'))?.start_date, '2026-01-20')
  // O agrupamento (o cronograma) nao tem folha de caderno.
  assert.equal(origin.has(compositionGroupId('A')), false)

  // Os vínculos ficam dentro do cronograma de origem, com as pontas prefixadas.
  assert.equal(ds.dependencies.length, 1)
  assert.equal(ds.dependencies[0].predecessor_id, compositionTaskId('A', 'a2'))
  assert.equal(ds.dependencies[0].successor_id, compositionTaskId('A', 'a3'))

  // As linhas que agrupam outras são as que nascem recolhidas.
  const parents = compositionParentIds(ds.tasks)
  assert.ok(parents.has(compositionGroupId('A')))
  assert.ok(parents.has(compositionTaskId('A', 'a1')))
  assert.ok(!parents.has(compositionTaskId('A', 'a2')))
})

// ---------- Linha do tempo ----------
const boardTasks: TaskRow[] = [
  baseTask({
    id: 'b1',
    name: 'Planejamento',
    start_date: '2026-01-05',
    end_date: '2026-02-10',
    progress: 100,
    color: '#f4bc4f',
    sector_name: 'SGS;STI 1',
    position: 0,
  }),
  baseTask({
    id: 'b1a',
    parent_id: 'b1',
    name: 'Levantar requisitos',
    start_date: '2026-01-05',
    end_date: '2026-01-20',
    progress: 60,
    responsible_name: 'Bob Johnson',
    position: 0,
  }),
  baseTask({
    id: 'b1b',
    parent_id: 'b1',
    name: 'Preparar lançamento',
    start_date: '2026-01-21',
    end_date: '2026-02-10',
    progress: 0,
    position: 1,
  }),
  baseTask({
    id: 'b2',
    name: 'Marketing',
    start_date: '2026-02-01',
    end_date: '2026-03-15',
    progress: 30,
    color: '#f48e5e',
    sector_name: 'Engenharia',
    position: 1,
  }),
  baseTask({
    id: 'b2a',
    parent_id: 'b2',
    name: 'Campanha',
    start_date: '2026-02-01',
    end_date: '2026-03-15',
    progress: 30,
    position: 0,
  }),
]

check('linha do tempo: a tarefa abre a linha e as subtarefas vêm abaixo', () => {
  const rows = buildTimelineRows(boardTasks)
  assert.deepEqual(rows.map((row) => row.id), ['b1', 'b1a', 'b1b', 'b2', 'b2a'])
  assert.equal(rows[0].kind, 'task')
  assert.equal(rows[0].depth, 0)
  assert.equal(rows[1].kind, 'subtask')
  assert.equal(rows[1].depth, 1)
  // A tarefa mostra os setores (uma etiqueta por nome); a subtarefa não
  // mostra etiqueta nenhuma — o responsável é dela, e não do quadro.
  assert.deepEqual(rows[0].labels, ['SGS', 'STI 1'])
  assert.deepEqual(rows[1].labels, [])
  assert.deepEqual(rows[3].labels, ['Engenharia'])
})

check('linha do tempo: a tarefa usa a cor saturada e a subtarefa o tom claro', () => {
  const rows = buildTimelineRows(boardTasks)
  const task = rows[0]
  const subtask = rows[1]
  // A tarefa fica na cor saturada; a subtarefa, no tom claro da mesma cor.
  assert.equal(task.color, '#f4bc4f')
  assert.equal(subtask.color, lightenColor('#f4bc4f'))
  // A subtarefa de outra tarefa tem o tom claro da sua própria raiz.
  assert.equal(rows[4].color, lightenColor('#f48e5e'))
})

check('linha do tempo: tarefa recolhida esconde as subtarefas', () => {
  const rows = buildTimelineRows(boardTasks, new Set(['b1']))
  assert.deepEqual(rows.map((row) => row.id), ['b1', 'b2', 'b2a'])
})

check('linha do tempo: escala em meses com quatro semanas cada', () => {
  const rows = buildTimelineRows(boardTasks)
  const scale = buildTimelineScale(rows)
  assert.deepEqual(scale.months.map((month) => month.label), ['Janeiro', 'Fevereiro', 'Março'])
  assert.equal(scale.months[0].days, 31)
  assert.equal(scale.months[1].days, 28)
  // Todos os meses têm a mesma largura.
  assert.equal(scale.months[0].width, scale.months[1].width)
  assert.equal(scale.width, scale.months.length * scale.months[0].width)
})

check('linha do tempo: a escala ocupa a largura disponível e rola além de 8 meses', () => {
  const rows = buildTimelineRows(boardTasks)
  // Três meses: dividem a largura disponível, deixando o respiro à direita.
  const fitted = buildTimelineScale(rows, 1500)
  assert.equal(fitted.months.length, 3)
  assert.equal(fitted.months[0].width, (1500 - TIMELINE_RIGHT_PADDING) / 3)
  assert.equal(fitted.width, 1500 - TIMELINE_RIGHT_PADDING)

  // Doze meses: no máximo 8 cabem; o resto vira rolagem horizontal.
  const longRows = buildTimelineRows([
    baseTask({ id: 'l1', name: 'Longa', start_date: '2026-01-05', end_date: '2026-12-20' }),
  ])
  const long = buildTimelineScale(longRows, 1600)
  assert.equal(long.months.length, 12)
  assert.equal(long.months[0].width, (1600 - TIMELINE_RIGHT_PADDING) / 8)
  assert.ok(long.width > 1600 - TIMELINE_RIGHT_PADDING, 'com 12 meses a linha do tempo deve ser mais larga que a área')
})

check('linha do tempo: as linhas ocupam a altura e rolam além de 25 unidades', () => {
  const rows = buildTimelineRows(boardTasks)
  // boardTasks: 2 tarefas (2 unidades cada) + 3 subtarefas = 7 unidades.
  const fitted = fitTimelineRows(rows, 700)
  const total = fitted.reduce((sum, row) => sum + row.height, 0)
  assert.equal(Math.round(total), 700)
  // A tarefa vale duas unidades; a subtarefa, uma.
  assert.equal(fitted[0].height, fitted[1].height * 2)

  // Acima de 25 unidades: a altura de referência é mantida e a área rola.
  const many = buildTimelineRows(
    Array.from({ length: 30 }, (_, index) =>
      baseTask({ id: 'm' + index, name: 'Atividade ' + index, position: index }),
    ),
  )
  const scrolled = fitTimelineRows(many, 650)
  const scrolledTotal = scrolled.reduce((sum, row) => sum + row.height, 0)
  assert.ok(scrolledTotal > 650, 'com 30 linhas a área deve ser mais alta que a área visível')
  assert.equal(Math.round(scrolled[0].height), Math.round((650 / 25) * 2))
})

check('linha do tempo: posição horizontal das datas', () => {
  const rows = buildTimelineRows(boardTasks)
  const scale = buildTimelineScale(rows)
  assert.equal(xOfDate(scale, '2026-01-01'), 0)
  // Um mês tem 31 dias: o dia 15 fica no meio do mês.
  const middle = xOfDate(scale, '2026-01-16')
  assert.ok(middle > scale.months[0].width * 0.4 && middle < scale.months[0].width * 0.6)
  // O dia seguinte fica no início do mês seguinte.
  assert.equal(Math.round(xOfDate(scale, '2026-02-01')), scale.months[0].width)
})

check('linha do tempo: dependências só aparecem quando as duas pontas estão visíveis', () => {
  const rows = buildTimelineRows(boardTasks)
  const representatives = buildVisibleRepresentatives(boardTasks, new Set())
  const view = buildDependencyView(
    [
      { id: 'd1', project_id: 'p', predecessor_id: 'b1a', successor_id: 'b1b', type: 'FS', lag: 0, created_at: '' },
      { id: 'd2', project_id: 'p', predecessor_id: 'b1a', successor_id: 'inexistente', type: 'FS', lag: 0, created_at: '' },
    ],
    rows,
    representatives,
    computeEffectiveRanges(boardTasks),
    null,
  )
  assert.deepEqual(view.links.map((link) => link.id), ['d1'])
})

check('linha do tempo: mover desloca a atividade e a subárvore preservando os intervalos', () => {
  const { changed } = applyMovePeriod(boardTasks, 'b1', '2026-01-12', '2026-02-17')
  const byId = new Map(changed.map((task) => [task.id, task]))
  assert.equal(byId.get('b1')!.start_date, '2026-01-12')
  assert.equal(byId.get('b1')!.end_date, '2026-02-17')
  assert.equal(byId.get('b1a')!.start_date, '2026-01-12')
  assert.equal(byId.get('b1a')!.end_date, '2026-01-27')
  assert.equal(byId.get('b1b')!.start_date, '2026-01-28')
})

check('linha do tempo: redimensionar altera o período próprio da atividade', () => {
  const { changed } = applyResizePeriod(boardTasks, 'b1a', '2026-01-10', '2026-01-25')
  assert.equal(changed.length, 1)
  assert.equal(changed[0].start_date, '2026-01-10')
  assert.equal(changed[0].end_date, '2026-01-25')

  // Um fim anterior ao início é ajustado.
  const invalid = applyResizePeriod(boardTasks, 'b1a', '2026-01-25', '2026-01-10')
  assert.equal(invalid.changed[0].start_date, '2026-01-10')
  assert.equal(invalid.changed[0].end_date, '2026-01-25')
})

check('linha do tempo: ajustar o início mexe só na ponta do começo', () => {
  const { changed } = applyAdjustEdgePeriod(boardTasks, 'b1', 'start', '2026-01-10')
  const byId = new Map(changed.map((task) => [task.id, task]))
  // O começo do período efetivo é o da tarefa e o da primeira subtarefa:
  // as duas andam, porque as duas o definem.
  assert.equal(byId.get('b1')!.start_date, '2026-01-10')
  assert.equal(byId.get('b1a')!.start_date, '2026-01-10')
  // A outra ponta fica como estava.
  assert.equal(byId.get('b1')!.end_date, '2026-02-10')
  assert.equal(byId.get('b1a')!.end_date, '2026-01-20')
  // A subtarefa seguinte não entra na conta.
  assert.equal(byId.has('b1b'), false)
})

check('linha do tempo: ajustar o fim mexe só na ponta do fim', () => {
  const { changed } = applyAdjustEdgePeriod(boardTasks, 'b1', 'end', '2026-02-15')
  const byId = new Map(changed.map((task) => [task.id, task]))
  assert.equal(byId.get('b1')!.end_date, '2026-02-15')
  assert.equal(byId.get('b1b')!.end_date, '2026-02-15')
  // O começo fica como estava.
  assert.equal(byId.get('b1')!.start_date, '2026-01-05')
  assert.equal(byId.get('b1b')!.start_date, '2026-01-21')
  assert.equal(byId.has('b1a'), false)
})

check('linha do tempo: a ponta ajustada não passa da atividade vizinha', () => {
  // O começo de b1 não passa do começo da subtarefa seguinte (21/01).
  const start = applyAdjustEdgePeriod(boardTasks, 'b1', 'start', '2026-01-25')
  const byStart = new Map(start.changed.map((task) => [task.id, task]))
  assert.equal(byStart.get('b1')!.start_date, '2026-01-21')
  // E a subtarefa que define o começo não vira um período invertido.
  assert.equal(byStart.get('b1a')!.start_date, '2026-01-20')

  // O fim de b1 não passa do fim da subtarefa anterior (20/01).
  const end = applyAdjustEdgePeriod(boardTasks, 'b1', 'end', '2026-01-15')
  const byEnd = new Map(end.changed.map((task) => [task.id, task]))
  assert.equal(byEnd.get('b1')!.end_date, '2026-01-20')
})

check('linha do tempo: a borda do período pertence a quem a define', () => {
  // O pai começa depois da filha: quem define o começo do período efetivo
  // é a filha, e é ela que se move.
  const tree: TaskRow[] = [
    baseTask({ id: 'p', name: 'Tarefa', start_date: '2026-01-10', end_date: '2026-01-20' }),
    baseTask({ id: 'c', parent_id: 'p', name: 'Subtarefa', start_date: '2026-01-05', end_date: '2026-01-15' }),
  ]
  const { changed } = applyAdjustEdgePeriod(tree, 'p', 'start', '2026-01-02')
  const byId = new Map(changed.map((task) => [task.id, task]))
  assert.equal(byId.get('c')!.start_date, '2026-01-02')
  // O período próprio do pai não é mexido.
  assert.equal(byId.has('p'), false)
})

check('linha do tempo: o marco anda com uma data só', () => {
  const tree: TaskRow[] = [
    baseTask({
      id: 'm',
      name: 'Marco',
      start_date: '2026-01-05',
      end_date: '2026-01-05',
      is_milestone: true,
    }),
  ]
  const start = applyAdjustEdgePeriod(tree, 'm', 'start', '2026-01-10')
  assert.equal(start.changed[0].start_date, '2026-01-10')
  assert.equal(start.changed[0].end_date, '2026-01-10')

  const end = applyAdjustEdgePeriod(tree, 'm', 'end', '2026-01-12')
  assert.equal(end.changed[0].start_date, '2026-01-12')
  assert.equal(end.changed[0].end_date, '2026-01-12')
})
// ---------- Posição e numeração ----------
check('numeração: o número segue a posição, não a ordem de criação', () => {
  // As atividades foram gravadas numa ordem que não é a das posições.
  const shuffled: TaskRow[] = [
    baseTask({ id: 'g', name: 'Grupo', position: 0 }),
    baseTask({ id: 's1', name: 'C', position: 2, parent_id: 'g' }),
    baseTask({ id: 's2', name: 'A', position: 0, parent_id: 'g' }),
    baseTask({ id: 's3', name: 'B', position: 1, parent_id: 'g' }),
  ]
  const numbers = buildActivityNumbers(shuffled)
  assert.equal(numbers.get('s2'), 1)
  assert.equal(numbers.get('s3'), 2)
  assert.equal(numbers.get('s1'), 3)
  // O agrupamento não recebe número.
  assert.equal(numbers.get('g'), undefined)

  // E o quadro mostra a mesma ordem.
  const rows = buildTimelineRows(shuffled)
  assert.deepEqual(rows.map((row) => row.id), ['g', 's2', 's3', 's1'])
  assert.deepEqual(rows.map((row) => row.number), [0, 1, 2, 3])
})

check('posição: a posição entre as irmãs vem da ordem das posições', () => {
  const tasks: TaskRow[] = [
    baseTask({ id: 'g', name: 'Grupo', position: 0 }),
    baseTask({ id: 'c', name: 'C', position: 2, parent_id: 'g' }),
    baseTask({ id: 'a', name: 'A', position: 0, parent_id: 'g' }),
    baseTask({ id: 'b', name: 'B', position: 1, parent_id: 'g' }),
  ]
  assert.deepEqual(siblingPosition(tasks, 'a'), { current: 1, total: 3 })
  assert.deepEqual(siblingPosition(tasks, 'b'), { current: 2, total: 3 })
  assert.deepEqual(siblingPosition(tasks, 'c'), { current: 3, total: 3 })
})

check('posição: subir troca com a irmã imediatamente acima e renumera', () => {
  const tasks: TaskRow[] = [
    baseTask({ id: 'a', name: 'A', position: 0, parent_id: 'g' }),
    baseTask({ id: 'b', name: 'B', position: 1, parent_id: 'g' }),
    baseTask({ id: 'c', name: 'C', position: 2, parent_id: 'g' }),
  ]
  const result = applyMoveTask(tasks, { id: 'c', mode: 'up' })
  assert.ok(result.ok)
  if (result.ok) {
    const numbers = buildActivityNumbers(result.tasks)
    assert.equal(numbers.get('a'), 1)
    assert.equal(numbers.get('c'), 2)
    assert.equal(numbers.get('b'), 3)
    assert.deepEqual(siblingPosition(result.tasks, 'c'), { current: 2, total: 3 })
  }
})

// ---------- Setor e responsável (etiquetas) ----------
check('etiquetas: o texto do campo vira lista de nomes', () => {
  assert.deepEqual(splitNames('Engenharia; Obras'), ['Engenharia', 'Obras'])
  // A virgula e a heranca das atividades cadastradas antes das etiquetas.
  assert.deepEqual(splitNames('SGS, SPI, STI 1, Presidência'), ['SGS', 'SPI', 'STI 1', 'Presidência'])
  assert.deepEqual(splitNames('  Ana ;  Bruno  '), ['Ana', 'Bruno'])
  // Nome repetido (ignorando caixa e acentos) fica um so.
  assert.deepEqual(splitNames('Engenharia; engenharia'), ['Engenharia'])
  assert.deepEqual(splitNames(''), [])
  assert.deepEqual(splitNames(null), [])
})

check('etiquetas: normalização compatível com o banco', () => {
  // O banco aceita NULL ou um texto de 1 a 500 caracteres: string vazia viola
  // a restrição e derruba o salvamento da atividade e das dependências.
  assert.equal(normalizeNames(''), null)
  assert.equal(normalizeNames('   '), null)
  assert.equal(normalizeNames(null), null)
  assert.equal(normalizeNames(undefined), null)
  assert.equal(normalizeNames('  Bob Johnson '), 'Bob Johnson')
  // As etiquetas voltam para o banco separadas por ponto e virgula.
  assert.equal(normalizeNames('Ana; Bruno'), 'Ana;Bruno')
  assert.equal(normalizeNames('SGS, SPI'), 'SGS;SPI')
  assert.equal(joinNames(['Ana', 'Bruno']), 'Ana;Bruno')
  assert.equal(displayNames('Ana; Bruno'), 'Ana, Bruno')
})

// ---------- Filtros de setor e responsável ----------
const filterTasks: TaskRow[] = [
  baseTask({ id: 'f1', name: 'Projeto', sector_name: 'Engenharia', responsible_name: 'Ana' }),
  baseTask({ id: 'f2', name: 'Obra', sector_name: 'Engenharia; Obras', responsible_name: 'Bruno; Carla' }),
  baseTask({ id: 'f3', name: 'Projeto', sector_name: 'Obras', responsible_name: 'Carla' }),
  baseTask({ id: 'f4', name: 'Sem filtro' }),
]

check('filtros: as opções são os nomes cadastrados no cronograma', () => {
  const options = collectLabelOptions(filterTasks)
  assert.deepEqual(options.sectors, ['Engenharia', 'Obras'])
  assert.deepEqual(options.responsibles, ['Ana', 'Bruno', 'Carla'])
})

check('filtros: cada filtro olha o seu campo e os dois se cortam', () => {
  assert.equal(taskMatchesFilter(filterTasks[0], { sectors: ['Engenharia'], responsibles: [] }), true)
  // "Ana" é responsável, nao setor: o filtro de setor nao a alcanca.
  assert.equal(taskMatchesFilter(filterTasks[0], { sectors: ['Ana'], responsibles: [] }), false)
  assert.equal(taskMatchesFilter(filterTasks[0], { sectors: [], responsibles: ['Ana'] }), true)
  // Com os dois marcados, a atividade precisa atender aos dois.
  assert.equal(taskMatchesFilter(filterTasks[1], { sectors: ['Obras'], responsibles: ['Bruno'] }), true)
  // Só o responsavel bate: o setor marcado nao esta na atividade.
  assert.equal(taskMatchesFilter(filterTasks[0], { sectors: ['Obras'], responsibles: ['Ana'] }), false)
  // Sem marcacao, tudo passa.
  assert.equal(taskMatchesFilter(filterTasks[3], { sectors: [], responsibles: [] }), true)
})

check('filtros: as opções de um filtro são recortadas pela escolha do outro', () => {
  const options = availableLabelOptions(filterTasks, { sectors: ['Obras'], responsibles: [] })
  // Só ficam os responsaveis que trabalham com o setor escolhido.
  assert.deepEqual(options.responsibles, ['Bruno', 'Carla'])
  // Na outra direcao: com o responsavel escolhido, ficam os setores dele.
  const byResponsible = availableLabelOptions(filterTasks, { sectors: [], responsibles: ['Ana'] })
  assert.deepEqual(byResponsible.sectors, ['Engenharia'])
  // Sem escolha no outro filtro, a lista inteira continua.
  const free = availableLabelOptions(filterTasks, { sectors: [], responsibles: [] })
  assert.deepEqual(free.sectors, ['Engenharia', 'Obras'])
  assert.deepEqual(free.responsibles, ['Ana', 'Bruno', 'Carla'])
})

check('filtros: as atividades visíveis são as que passam pelo filtro', () => {
  assert.equal(visibleTaskIds(filterTasks, { sectors: [], responsibles: [] }), null)
  const ids = visibleTaskIds(filterTasks, { sectors: ['Obras'], responsibles: [] })
  assert.deepEqual([...(ids ?? [])].sort(), ['f2', 'f3'])
})

// ---------- Filtros por atividade (setor da raiz, responsavel de cada uma) ----------
const groupTasks: TaskRow[] = [
  baseTask({ id: 'g1', name: 'Requisitos', sector_name: 'SGS;SPI' }),
  baseTask({ id: 'g1a', parent_id: 'g1', name: 'Levantar', responsible_name: 'Ana' }),
  baseTask({ id: 'g1b', parent_id: 'g1', name: 'Documentar', responsible_name: 'Bruno' }),
  baseTask({ id: 'g2', name: 'Obras', sector_name: 'Obras' }),
  baseTask({ id: 'g2a', parent_id: 'g2', name: 'Executar', responsible_name: 'Carla' }),
]

check('filtros: o setor vale para a atividade inteira e o responsável é de cada subtarefa', () => {
  const ctx = buildLabelContext(groupTasks)
  // O setor é o da raiz: a subtarefa herda o setor da atividade.
  assert.equal(taskMatchesFilter(groupTasks[1], { sectors: ['SGS'], responsibles: [] }, ctx), true)
  assert.equal(taskMatchesFilter(groupTasks[1], { sectors: ['Obras'], responsibles: [] }, ctx), false)
  // O responsavel é o da propria subtarefa.
  assert.equal(taskMatchesFilter(groupTasks[1], { sectors: [], responsibles: ['Ana'] }, ctx), true)
  assert.equal(taskMatchesFilter(groupTasks[2], { sectors: [], responsibles: ['Ana'] }, ctx), false)
  // Com os dois filtros, a atividade precisa ter o setor escolhido e a
  // subtarefa o responsavel escolhido.
  assert.equal(taskMatchesFilter(groupTasks[1], { sectors: ['SGS'], responsibles: ['Ana'] }, ctx), true)
  assert.equal(taskMatchesFilter(groupTasks[2], { sectors: ['SGS'], responsibles: ['Bruno'] }, ctx), true)
  assert.equal(taskMatchesFilter(groupTasks[2], { sectors: ['Obras'], responsibles: ['Bruno'] }, ctx), false)
})

check('filtros: a cascata usa a atividade inteira', () => {
  // O setor SGS responde por Ana e Bruno (as subtarefas da atividade).
  const responsibles = relatedResponsibles(groupTasks, ['SGS'])
  assert.deepEqual([...responsibles].sort(), ['ana', 'bruno'])
  // O responsavel Ana responde pelos setores da atividade dela (SGS e SPI).
  assert.deepEqual([...relatedSectors(groupTasks, ['Ana'])].sort(), ['sgs', 'spi'])
})

check('filtros: os pais entram como contexto da atividade que respondeu', () => {
  const ids = visibleTaskIds(groupTasks, { sectors: [], responsibles: ['Ana'] })
  // A subtarefa que respondeu e a raiz da atividade (contexto).
  assert.deepEqual([...(ids ?? [])].sort(), ['g1', 'g1a'])
  // Pelo setor, responde a atividade inteira.
  const porSetor = visibleTaskIds(groupTasks, { sectors: ['SGS'], responsibles: [] })
  assert.deepEqual([...(porSetor ?? [])].sort(), ['g1', 'g1a', 'g1b'])
})

check('linha do tempo: o filtro deixa só as atividades marcadas e promove as órfãs', () => {
  const tree: TaskRow[] = [
    baseTask({ id: 'p', name: 'Grupo', sector_name: 'Engenharia' }),
    baseTask({ id: 'c', parent_id: 'p', name: 'Subtarefa', sector_name: 'Obras' }),
    baseTask({ id: 'o', name: 'Outra', sector_name: 'Jurídico' }),
  ]
  const rows = buildTimelineRows(tree, new Set<string>(), new Set(['c']))
  // A subtarefa fica na raiz: o pai nao passou pelo filtro.
  assert.deepEqual(rows.map((row) => row.id), ['c'])
  assert.equal(rows[0].depth, 0)
  assert.equal(rows[0].kind, 'task')
  assert.equal(rows[0].hasChildren, false)
})

// ---------- Status da execução ----------
check('status: o selo da execução deriva do progresso', () => {
  assert.equal(executionStatus(0).label, 'Não iniciada')
  assert.equal(executionStatus(45).label, 'Em andamento')
  assert.equal(executionStatus(99).label, 'Em andamento')
  assert.equal(executionStatus(100).label, 'Concluída')
  assert.equal(executionStatus(100).className, 'tdm-status-done')
})

// ---------- Dependências: cadeia, candidatas, conflitos e traçado ----------
const depTasks: TaskRow[] = [
  baseTask({ id: 'g1', name: 'Requisitos', position: 0, start_date: '2026-01-05', end_date: '2026-01-20' }),
  baseTask({ id: 'g1a', parent_id: 'g1', name: 'Levantar', position: 0, start_date: '2026-01-05', end_date: '2026-01-10' }),
  baseTask({ id: 'g1b', parent_id: 'g1', name: 'Validar', position: 1, start_date: '2026-01-12', end_date: '2026-01-20' }),
  baseTask({ id: 'g2', name: 'Desenvolvimento', position: 1, start_date: '2026-01-08', end_date: '2026-01-15' }),
  baseTask({ id: 's1', name: 'Planejar', position: 2, start_date: '2026-01-01', end_date: '2026-01-03' }),
]

const depDeps: DependencyRow[] = [
  { id: 'd1', project_id: 'p', predecessor_id: 's1', successor_id: 'g1a', type: 'FS', lag: 0, created_at: '' },
  { id: 'd2', project_id: 'p', predecessor_id: 'g1a', successor_id: 'g1b', type: 'FS', lag: 0, created_at: '' },
]

check('dependências: a cadeia reúne predecessoras e sucessoras, diretas e indiretas', () => {
  const chain = buildDependencyChain(depDeps, 'g1b')
  assert.deepEqual([...chain.before].sort(), ['g1a', 's1'])
  assert.equal(chain.after.size, 0)

  const forward = buildDependencyChain(depDeps, 's1')
  assert.deepEqual([...forward.after].sort(), ['g1a', 'g1b'])
  assert.equal(forward.before.size, 0)
})

check('dependências: as candidatas excluem a própria, os ancestrais, as subtarefas e os ciclos', () => {
  const numbers = buildActivityNumbers(depTasks)
  // Só as atividades reais (sem subtarefas) recebem número: o agrupamento
  // g1 é pulado.
  assert.equal(numbers.get('g1'), undefined)
  assert.equal(numbers.get('g1a'), 1)
  assert.equal(numbers.get('g1b'), 2)
  assert.equal(numbers.get('g2'), 3)
  assert.equal(numbers.get('s1'), 4)

  // A linha do agrupamento não recebe número no quadro.
  const rows = buildTimelineRows(depTasks)
  assert.equal(rows[0].number, 0)
  assert.equal(rows[1].number, 1)

  // Editando a subtarefa g1b: nem ela, nem o grupo pai ficam na lista.
  const candidates = listPredecessorCandidates(depTasks, depDeps, 'g1b', numbers)
  const ids = candidates.map((candidate) => candidate.id)
  assert.ok(!ids.includes('g1b'))
  assert.ok(!ids.includes('g1'))
  assert.ok(ids.includes('g1a'))
  assert.ok(ids.includes('g2'))
  assert.ok(ids.includes('s1'))

  // Editando s1: g1a e g1b já levam até ela e fechariam um ciclo.
  const forS1 = listPredecessorCandidates(depTasks, depDeps, 's1', numbers).map((candidate) => candidate.id)
  assert.ok(!forS1.includes('g1a'))
  assert.ok(!forS1.includes('g1b'))

  // O agrupamento (g1, que tem subtarefas) não é uma atividade real: não entra
  // na lista de predecessoras.
  const forG2 = listPredecessorCandidates(depTasks, depDeps, 'g2', numbers).map((candidate) => candidate.id)
  assert.ok(!forG2.includes('g1'))
  assert.ok(forG2.includes('g1a'))
  assert.ok(forG2.includes('g1b'))

  // As candidatas vêm agrupadas pela atividade pai.
  const groups = groupDependencyCandidates(candidates)
  assert.deepEqual(groups.map((group) => group.id).sort(), ['g1', 'root'])
  assert.equal(groups.find((group) => group.id === 'g1')?.label, 'Requisitos')
})

check('dependências: conflito só quando a sucessora começa antes da predecessora', () => {
  const numbers = buildActivityNumbers(depTasks)
  const candidates = listPredecessorCandidates(depTasks, depDeps, 'g1b', numbers)
  const g1a = candidates.find((candidate) => candidate.id === 'g1a')!

  // Mesmo dia ou depois: válido.
  assert.equal(detectDependencyDateConflicts([g1a], '2026-01-05').length, 0)
  assert.equal(detectDependencyDateConflicts([g1a], '2026-01-12').length, 0)

  // Antes: conflito.
  const conflicts = detectDependencyDateConflicts([g1a], '2026-01-03')
  assert.equal(conflicts.length, 1)
  assert.equal(conflicts[0].predecessorStart, '2026-01-05')

  // "Ajustar datas": o início vai para o da predecessora, com a mesma duração.
  const aligned = alignDatesToPredecessors('2026-01-03', '2026-01-10', conflicts)
  assert.equal(aligned.start, '2026-01-05')
  assert.equal(aligned.end, '2026-01-12')
})

check('dependências: a visão do quadro dá o papel de cada linha e de cada vínculo', () => {
  const rows = buildTimelineRows(depTasks)
  const representatives = buildVisibleRepresentatives(depTasks, new Set())
  const ranges = computeEffectiveRanges(depTasks)
  const view = buildDependencyView(depDeps, rows, representatives, ranges, 'g1b')

  assert.equal(view.chainActive, true)
  assert.equal(view.roles.get('g1b'), 'selected')
  assert.equal(view.roles.get('g1a'), 'before')
  assert.equal(view.roles.get('s1'), 'before')
  assert.equal(view.roles.get('g2'), 'neutral')
  // O vínculo que entra na selecionada é laranja.
  assert.equal(view.links.find((link) => link.id === 'd2')?.role, 'before')
  assert.equal(view.links.find((link) => link.id === 'd1')?.role, 'before')

  // A sucessora que começa antes da predecessora é marcada como conflito.
  const conflictView = buildDependencyView(
    [
      { id: 'd3', project_id: 'p', predecessor_id: 'g1b', successor_id: 's1', type: 'FS', lag: 0, created_at: '' },
    ],
    rows,
    representatives,
    ranges,
    'g1b',
  )
  assert.equal(conflictView.links[0].conflict, true)

  // Com o grupo recolhido, a linha nasce na barra resumo.
  const collapsed = buildVisibleRepresentatives(depTasks, new Set(['g1']))
  assert.equal(collapsed.get('g1a'), 'g1')
  assert.equal(collapsed.get('g1b'), 'g1')
  const collapsedView = buildDependencyView(
    depDeps,
    buildTimelineRows(depTasks, new Set(['g1'])),
    collapsed,
    ranges,
    'g1b',
  )
  assert.equal(collapsedView.roles.get('g1'), 'selected')
})

// ---------- Roteador global de dependências (Regra A) ----------
const routeRow = (rowId: string, x: number, width: number, centerY: number, barHeight = 9, rowHeight = 26): DependencyRouteBar => ({
  rowId,
  x,
  y: centerY - rowHeight / 2,
  width,
  height: rowHeight,
  barHeight,
})

type RouteSegment = { ax: number; ay: number; bx: number; by: number }

function routePoints(d: string): Array<Array<[number, number]>> {
  const subpaths: Array<Array<[number, number]>> = []
  const token = /([ML])\s*(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)/g
  let match: RegExpExecArray | null
  while ((match = token.exec(d)) !== null) {
    const point: [number, number] = [Number(match[2]), Number(match[3])]
    if (match[1] === 'M') subpaths.push([point])
    else if (subpaths.length > 0) subpaths[subpaths.length - 1].push(point)
  }
  return subpaths
}

function routeBends(d: string): number {
  let total = 0
  for (const subpath of routePoints(d)) total += Math.max(0, subpath.length - 2)
  return total
}

function routeSegments(d: string): RouteSegment[] {
  const segments: RouteSegment[] = []
  for (const subpath of routePoints(d)) {
    for (let i = 1; i < subpath.length; i += 1) {
      segments.push({ ax: subpath[i - 1][0], ay: subpath[i - 1][1], bx: subpath[i][0], by: subpath[i][1] })
    }
  }
  return segments
}

/**
 * O chip é uma pílula (retângulo com pontas arredondadas), não um retângulo.
 * Um segmento que entra pela porta lateral deslocada atravessa o canto do
 * retângulo circunscrito, mas fica fora da pílula — por isso o teste usa a
 * geometria real do chip, com uma margem interna de 0,3 px.
 */
function segmentEntersPill(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  bar: DependencyRouteBar,
  eps = 0.3,
): boolean {
  const cy = bar.y + bar.height / 2
  const radius = Math.min(bar.barHeight, bar.width) / 2
  const inner = radius - eps
  if (inner <= 0) return false
  const leftCap = bar.x + radius
  const rightCap = bar.x + bar.width - radius
  const length = Math.hypot(bx - ax, by - ay)
  const steps = Math.max(2, Math.ceil(length / 0.2))
  for (let index = 0; index <= steps; index += 1) {
    const t = index / steps
    const x = ax + (bx - ax) * t
    const y = ay + (by - ay) * t
    if (x >= leftCap && x <= rightCap) {
      if (Math.abs(y - cy) < inner) return true
    } else if (x < leftCap) {
      if ((x - leftCap) * (x - leftCap) + (y - cy) * (y - cy) < inner * inner) return true
    } else if ((x - rightCap) * (x - rightCap) + (y - cy) * (y - cy) < inner * inner) {
      return true
    }
  }
  return false
}

function assertRoutesClear(
  routes: Map<string, { d: string }>,
  bars: DependencyRouteBar[],
  label: string,
): void {
  assert.ok(routes.size > 0, label + ': nenhuma rota foi gerada')
  for (const [id, route] of routes) {
    for (const segment of routeSegments(route.d)) {
      for (const bar of bars) {
        assert.equal(
          segmentEntersPill(segment.ax, segment.ay, segment.bx, segment.by, bar),
          false,
          label + ': ' + id + ' atravessa o chip ' + bar.rowId,
        )
      }
    }
    // O último trecho antes de uma porta lateral precisa ter o tamanho mínimo
    // para caber a seta sem encostar na dobra anterior nem no chip.
    const subpaths = routePoints(route.d)
    const lastSubpath = subpaths[subpaths.length - 1] ?? []
    if (lastSubpath.length >= 2) {
      const a = lastSubpath[lastSubpath.length - 2]
      const b = lastSubpath[lastSubpath.length - 1]
      if (Math.abs(a[1] - b[1]) < 0.05) {
        const tail = Math.abs(b[0] - a[0])
        assert.ok(tail >= 15.9, label + ': ' + id + ' tem aproximação horizontal curta (' + tail.toFixed(1) + ' px)')
      }
    }
  }
  const ids = [...routes.keys()]
  for (let i = 0; i < ids.length; i += 1) {
    for (let j = i + 1; j < ids.length; j += 1) {
      const a = routeSegments(routes.get(ids[i])!.d)
      const b = routeSegments(routes.get(ids[j])!.d)
      for (const sa of a) {
        for (const sb of b) {
          // Cruzamento ou sobreposição entre elos diferentes: nenhum trecho
          // pode se tocar (os testes não compartilham portas).
          const collinearH = Math.abs(sa.ay - sa.by) < 0.05 && Math.abs(sb.ay - sb.by) < 0.05 && Math.abs(sa.ay - sb.ay) < 0.05
          const collinearV = Math.abs(sa.ax - sa.bx) < 0.05 && Math.abs(sb.ax - sb.bx) < 0.05 && Math.abs(sa.ax - sb.ax) < 0.05
          if (collinearH) {
            const overlap = Math.min(Math.max(sa.ax, sa.bx), Math.max(sb.ax, sb.bx)) - Math.max(Math.min(sa.ax, sa.bx), Math.min(sb.ax, sb.bx))
            assert.ok(overlap <= 0.05, label + ': ' + ids[i] + ' e ' + ids[j] + ' se sobrepõem')
            continue
          }
          if (collinearV) {
            const overlap = Math.min(Math.max(sa.ay, sa.by), Math.max(sb.ay, sb.by)) - Math.max(Math.min(sa.ay, sa.by), Math.min(sb.ay, sb.by))
            assert.ok(overlap <= 0.05, label + ': ' + ids[i] + ' e ' + ids[j] + ' se sobrepõem')
            continue
          }
          // Um vertical e outro horizontal: cruzam se o x do vertical está no
          // intervalo do horizontal e o y do horizontal está no intervalo do vertical.
          const aHorizontal = Math.abs(sa.ay - sa.by) < 0.05
          const bHorizontal = Math.abs(sb.ay - sb.by) < 0.05
          if (aHorizontal === bHorizontal) continue
          const horizontal = aHorizontal ? sa : sb
          const vertical = aHorizontal ? sb : sa
          const hx0 = Math.min(horizontal.ax, horizontal.bx) - 0.05
          const hx1 = Math.max(horizontal.ax, horizontal.bx) + 0.05
          const vy0 = Math.min(vertical.ay, vertical.by) - 0.05
          const vy1 = Math.max(vertical.ay, vertical.by) + 0.05
          const crosses = vertical.ax >= hx0 && vertical.ax <= hx1 && horizontal.ay >= vy0 && horizontal.ay <= vy1
          assert.ok(!crosses, label + ': ' + ids[i] + ' e ' + ids[j] + ' se cruzam')
        }
      }
    }
  }
}

check('roteador: elo de origem minúscula não some quando o corredor aperta', () => {
  // A origem é uma tarefa de um dia (pílula de poucos pixels) encostada nas
  // barras de três destinos que começam no dia seguinte: os três elos
  // disputam o mesmo corredor estreito à esquerda das barras e um deles pode
  // ficar sem trilho livre. Nenhum elo pode sumir do quadro.
  const tasks: TaskRow[] = [
    baseTask({ id: 'g1', name: 'Requisitos', start_date: '2026-01-01', end_date: '2026-03-31' }),
    baseTask({ id: 's', parent_id: 'g1', name: 'Tarefa de um dia', start_date: '2026-01-05', end_date: '2026-01-05' }),
    baseTask({ id: 'g2', name: 'Desenvolvimento', start_date: '2026-01-06', end_date: '2026-03-31' }),
  ]
  for (let index = 1; index <= 5; index += 1) {
    tasks.push(
      baseTask({
        id: 't' + index,
        parent_id: 'g2',
        name: 'Destino ' + index,
        start_date: '2026-01-06',
        end_date: '2026-03-31',
      }),
    )
  }
  const deps: DependencyRow[] = []
  for (let index = 1; index <= 5; index += 1) {
    deps.push({
      id: 'd' + index,
      project_id: 'p',
      predecessor_id: 's',
      successor_id: 't' + index,
      type: 'FS',
      lag: 0,
      created_at: '',
    })
  }
  const rows = buildTimelineRows(tasks, new Set())
  const ranges = computeEffectiveRanges(tasks)
  const representatives = buildVisibleRepresentatives(tasks, new Set())
  const view = buildDependencyView(deps, rows, representatives, ranges, 't5')
  const fitted = fitTimelineRows(rows, 400)
  const scale = buildTimelineScale(fitted, 1200)
  const boxes: Array<{ id: string; x: number; width: number; y: number; height: number; row: (typeof fitted)[number] }> = []
  let y = 0
  for (const row of fitted) {
    const x = row.start ? xOfDate(scale, row.start) : 0
    const width = row.start && row.end ? xOfEnd(scale, row.end) - x : 0
    boxes.push({ id: row.id, x, width, y, height: row.height, row })
    y += row.height
  }
  const byId = new Map(boxes.map((box) => [box.id, box]))
  const barOf = (box: (typeof boxes)[number]) => ({
    rowId: box.id,
    x: box.x,
    y: box.y,
    width: Math.max(box.width, 3),
    height: box.height,
    barHeight: box.row.kind === 'task' ? 16 : 9,
  })
  const requests = view.links.map((link) => {
    const from = byId.get(link.source)
    const to = byId.get(link.target)
    if (!from || !to) throw new Error('linha sem caixa: ' + link.id)
    return { id: link.id, source: barOf(from), target: barOf(to) }
  })
  const routes = routeDependencyPaths(requests, {
    bounds: { left: 0, top: 0, right: scale.width + TIMELINE_RIGHT_PADDING, bottom: y },
    obstacles: boxes.map(barOf),
  })
  assert.equal(requests.length, 5)
  assert.equal(routes.size, requests.length, 'todo elo precisa receber um caminho no quadro')
})

check('roteador: leque do MLE usa portas curtas e trilho livre, sem cruzar chips nem elos', () => {
  const bars = [
    routeRow('4', 456, 138, 13),
    routeRow('5', 456, 99, 39),
    routeRow('6', 561, 86, 65),
    routeRow('7', 640, 18, 91),
  ]
  const requests: DependencyRouteRequest[] = [
    { id: '4-5', source: bars[0], target: bars[1] },
    { id: '4-6', source: bars[0], target: bars[2] },
    { id: '5-7', source: bars[1], target: bars[3] },
  ]
  const routes = routeDependencyPaths(requests, { bounds: { left: 0, top: 0, right: 800, bottom: 130 }, obstacles: bars })
  assert.equal(routes.size, 3)
  for (const route of routes.values()) assert.equal(route.bridges.length, 0)
  assert.equal(routes.get('4-5')!.bridges.length + routes.get('4-6')!.bridges.length + routes.get('5-7')!.bridges.length, 0)

  // 4→5 e 4→6 saem pela base e entram pelo topo, em x diferentes.
  for (const id of ['4-5', '4-6']) {
    const points = routePoints(routes.get(id)!.d).flat()
    assert.equal(points.length, 2, id + ' deveria ser uma vertical direta')
    assert.ok(Math.abs(points[0][0] - points[1][0]) < 0.01, id + ' deveria ser vertical')
    assert.ok(points[1][1] > points[0][1], id + ' deveria descer')
    assert.equal(routeBends(routes.get(id)!.d), 0)
  }
  const p45 = routePoints(routes.get('4-5')!.d).flat()
  const p46 = routePoints(routes.get('4-6')!.d).flat()
  assert.ok(p45[0][0] >= 456 && p45[0][0] <= 555, 'porta de 4→5 deve ficar na sobreposição')
  assert.ok(p46[0][0] > 555, 'porta de 4→6 deve ficar fora do chip 5')

  // 5→7 usa o trilho livre à esquerda do chip 6 e entra pela esquerda de 7.
  const p57 = routePoints(routes.get('5-7')!.d).flat()
  assert.equal(routeBends(routes.get('5-7')!.d), 1)
  assert.ok(p57.some((point) => Math.abs(point[0] - 640) < 0.01 && Math.abs(point[1] - 91) < 0.5), 'deve entrar pela esquerda de 7')
  assert.ok(p57[0][1] > 39, 'deve sair pela base de 5')

  assertRoutesClear(routes as Map<string, { d: string }>, bars, 'MLE')
})

check('roteador: chip no meio da sobreposição obriga a contornar sem atravessar', () => {
  const bars = [
    routeRow('A', 100, 120, 13),
    routeRow('C', 90, 140, 39),
    routeRow('B', 120, 80, 65),
  ]
  const routes = routeDependencyPaths(
    [{ id: 'A-B', source: bars[0], target: bars[2] }],
    { bounds: { left: 0, top: 0, right: 360, bottom: 110 }, obstacles: bars },
  )
  assert.equal(routes.size, 1)
  assert.equal(routes.get('A-B')!.bridges.length, 0)
  assertRoutesClear(routes as Map<string, { d: string }>, bars, 'sobreposição bloqueada')
})

check('roteador: elo em L não cruza a vertical de outro elo (ocupação global)', () => {
  const bars = [
    routeRow('A', 80, 30, 13),
    routeRow('C', 105, 20, 39),
    routeRow('B', 140, 20, 65),
    routeRow('D', 105, 20, 91),
  ]
  const routes = routeDependencyPaths(
    [
      { id: 'A-B', source: bars[0], target: bars[2] },
      { id: 'C-D', source: bars[1], target: bars[3] },
    ],
    { bounds: { left: 0, top: 0, right: 260, bottom: 130 }, obstacles: bars },
  )
  assert.equal(routes.size, 2)
  assert.equal(routes.get('A-B')!.bridges.length, 0)
  assert.equal(routes.get('C-D')!.bridges.length, 0)
  assertRoutesClear(routes as Map<string, { d: string }>, bars, 'elos em L')
})

check('roteador: sucessora à esquerda (conflito) contorna sem atravessar chips', () => {
  const bars = [
    routeRow('A', 160, 40, 13),
    routeRow('B', 80, 40, 39),
  ]
  const routes = routeDependencyPaths(
    [{ id: 'A-B', source: bars[0], target: bars[1] }],
    { bounds: { left: 0, top: 0, right: 280, bottom: 90 }, obstacles: bars },
  )
  assert.equal(routes.size, 1)
  assert.equal(routes.get('A-B')!.bridges.length, 0)
  assertRoutesClear(routes as Map<string, { d: string }>, bars, 'conflito')
})

check('roteador: elo dentro do grupo recolhido (mesma barra) vira um laço limpo', () => {
  const bar = routeRow('G', 100, 60, 13)
  const routes = routeDependencyPaths(
    [{ id: 'self', source: bar, target: bar }],
    { bounds: { left: 0, top: 0, right: 280, bottom: 80 }, obstacles: [bar] },
  )
  assert.equal(routes.size, 1)
  assert.equal(routes.get('self')!.bridges.length, 0)
  assertRoutesClear(routes as Map<string, { d: string }>, [bar], 'laço')
})

check('roteador: alvo pequeno e sobreposto usa ligação direta e mantém a seta legível', () => {
  // Alvo de um dia (pílula quase circular) logo abaixo de uma barra larga e
  // dentro da projeção horizontal dela: cabe uma vertical direta, sem dobras.
  const bars = [
    routeRow('src', 280, 70, 13),
    routeRow('dot', 300, 9, 39),
    routeRow('below', 180, 130, 65),
  ]
  const routes = routeDependencyPaths(
    [{ id: 'src-dot', source: bars[0], target: bars[1] }],
    { bounds: { left: 0, top: 0, right: 440, bottom: 100 }, obstacles: bars },
  )
  assert.equal(routes.size, 1)
  const path = routes.get('src-dot')!
  assert.equal(path.bridges.length, 0)
  assert.equal(routeBends(path.d), 0, 'a sobreposição vertical deve ser uma reta')
  const points = routePoints(path.d).flat()
  const before = points[points.length - 2]
  const tip = points[points.length - 1]
  const tail = Math.abs(tip[0] - before[0]) + Math.abs(tip[1] - before[1])
  assert.ok(tail >= 15.9, 'o trecho final deve ter pelo menos 16 px para a seta')
  assertRoutesClear(routes as Map<string, { d: string }>, bars, 'alvo pequeno')
})

check('roteador: nós pequenos quase colados usam a ligação mais curta (8→9)', () => {
  // Duas pílulas circulares de um dia, em linhas vizinhas e quase coladas na
  // horizontal. Não há obstáculo: a rota deve ser um L curto, sem contorno.
  const bars = [routeRow('8', 632, 6.5, 24), routeRow('9', 639.5, 6, 50)]
  const routes = routeDependencyPaths(
    [{ id: '8-9', source: bars[0], target: bars[1] }],
    { bounds: { left: 0, top: 0, right: 700, bottom: 63 }, obstacles: bars },
  )
  assert.equal(routes.size, 1)
  const route = routes.get('8-9')!
  assert.equal(route.bridges.length, 0)
  const subpaths = routePoints(route.d)
  assert.equal(subpaths.length, 1, 'a ligação 8→9 deve ser um único caminho contínuo')
  const points = subpaths[0]
  assert.ok(points.length <= 3, 'a ligação 8→9 deve ter no máximo uma dobra, sem zigue-zague')
  assert.ok(routeBends(route.d) <= 1)
  // A ponta precisa tocar o topo real da pílula circular do 9 (50 - 3 = 47).
  const tip = points[points.length - 1]
  assert.ok(Math.abs(tip[0] - 642.5) < 0.05)
  assert.ok(Math.abs(tip[1] - 47) < 0.05)
  const length = routeSegments(route.d).reduce((sum, seg) => sum + Math.abs(seg.bx - seg.ax) + Math.abs(seg.by - seg.ay), 0)
  assert.ok(length < 40, 'a ligação 8→9 não deve dar a volta (comprimento ' + length.toFixed(1) + ' px)')
  assertRoutesClear(routes as Map<string, { d: string }>, bars, 'nós colados')
})

check('roteador: pílulas pequenas sobrepostas ou coladas resolvem com reta ou um cotovelo', () => {
  const cases: Array<{ label: string; targetX: number; maxBends: number }> = [
    { label: 'sobreposição parcial', targetX: 82, maxBends: 0 },
    { label: 'coladas', targetX: 86, maxBends: 1 },
    { label: 'vão de 3 px', targetX: 89, maxBends: 1 },
  ]
  for (const item of cases) {
    const bars = [routeRow('s', 80, 6, 24), routeRow('t', item.targetX, 6, 50)]
    const routes = routeDependencyPaths(
      [{ id: 's-t', source: bars[0], target: bars[1] }],
      { bounds: { left: 0, top: 0, right: 260, bottom: 90 }, obstacles: bars },
    )
    assert.equal(routes.size, 1, item.label)
    const route = routes.get('s-t')!
    assert.equal(route.bridges.length, 0, item.label)
    assert.ok(routeBends(route.d) <= item.maxBends, item.label + ': dobras demais em ' + route.d)
    assertRoutesClear(routes as Map<string, { d: string }>, bars, item.label)
  }
})

check('roteador: topologia não planar usa pontes explícitas e nunca atravessa chips', () => {
  // K3,3: três origens e três destinos, todos ligados entre si. Não é planar,
  // então pelo menos uma travessia é inevitável — e ela precisa virar ponte.
  const bars = [
    routeRow('s0', 60, 70, 13),
    routeRow('s1', 60, 70, 39),
    routeRow('s2', 60, 70, 65),
    routeRow('t0', 190, 70, 91),
    routeRow('t1', 190, 70, 117),
    routeRow('t2', 190, 70, 143),
  ]
  const requests: DependencyRouteRequest[] = []
  for (let i = 0; i < 3; i += 1) {
    for (let j = 0; j < 3; j += 1) {
      requests.push({ id: 'e' + i + j, source: bars[i], target: bars[3 + j] })
    }
  }
  const routes = routeDependencyPaths(requests, {
    bounds: { left: 0, top: 0, right: 360, bottom: 170 },
    obstacles: bars,
  })
  assert.equal(routes.size, 9)
  let bridgeCount = 0
  for (const route of routes.values()) bridgeCount += route.bridges.length
  assert.ok(bridgeCount > 0, 'K3,3 precisa de pelo menos uma ponte')
  for (const route of routes.values()) {
    if (route.bridges.length > 0) {
      assert.ok(routePoints(route.d).length >= 2, 'ponte precisa abrir um vão no caminho')
      for (const bridge of route.bridges) {
        assert.ok(Number.isFinite(bridge.x) && Number.isFinite(bridge.y))
      }
    }
    for (const segment of routeSegments(route.d)) {
      for (const bar of bars) {
        assert.equal(
          segmentEntersPill(segment.ax, segment.ay, segment.bx, segment.by, bar),
          false,
          'ponte não pode atravessar o chip ' + bar.rowId,
        )
      }
    }
  }
})

check('linha do tempo: as semanas de calendário cobrem o mês inteiro, sem furo', () => {
  // Um mês de 31 dias: 1-8, 9-16, 17-24, 25-31.
  for (const [year, month] of [[2026, 1], [2026, 2], [2026, 4], [2027, 1]] as const) {
    const days = new Date(Date.UTC(year, month, 0)).getUTCDate()
    const weeks = calendarWeeksOfMonth(year, month)
    assert.ok(weeks.length >= 4 && weeks.length <= 6)
    assert.equal(weeks[0].firstDay, 1)
    assert.equal(weeks[weeks.length - 1].lastDay, days)
    let covered = 0
    for (let index = 0; index < weeks.length; index += 1) {
      const week = weeks[index]
      covered += week.lastDay - week.firstDay + 1
      // A coluna e a semana de calendario: comeca no domingo e termina no sabado.
      assert.equal(calendarWeekOf(week.startISO).startISO, week.startISO)
      assert.equal(calendarWeekOf(week.endISO).endISO, week.endISO)
      if (index > 0) assert.equal(week.firstDay, weeks[index - 1].lastDay + 1)
    }
    assert.equal(covered, days)
  }
  // Janeiro de 2027: seis semanas — a primeira vem de dezembro (e traz so
  // os dias 1 e 2) e a ultima tem um unico dia.
  const january = calendarWeeksOfMonth(2027, 1)
  assert.equal(january.length, 6)
  assert.equal(january[0].startISO, '2026-12-27')
  assert.equal(january[0].firstDay, 1)
  assert.equal(january[0].lastDay, 2)
  assert.equal(january[1].startISO, '2027-01-03')
  assert.equal(january[1].lastDay, 9)
  assert.equal(january[5].startISO, '2027-01-31')
  assert.equal(january[5].lastDay, 31)
})

check('linha do tempo: a semana de calendário vai de domingo a sábado', () => {
  // 1º de abril de 2026 é uma quarta-feira.
  assert.equal(dayOfWeek('2026-04-01'), 3)
  const week = calendarWeekOf('2026-04-01')
  assert.equal(week.startISO, '2026-03-29')
  assert.equal(week.endISO, '2026-04-04')
  // O sábado fecha a mesma semana; o domingo seguinte abre outra.
  assert.equal(calendarWeekOf('2026-04-04').startISO, '2026-03-29')
  assert.equal(calendarWeekOf('2026-04-05').startISO, '2026-04-05')
  assert.equal(calendarWeekOf('2026-04-05').endISO, '2026-04-11')
  // As colunas de abril de 2026 são as semanas de calendário que o
  // atravessam: a primeira vem de março (o dia 1 é uma quarta-feira).
  const april = {
    key: '2026-04',
    label: 'Abril',
    year: 2026,
    month: 4,
    startISO: '2026-04-01',
    endISO: '2026-04-30',
    days: 30,
    x: 0,
    width: 100,
  }
  const first = weekWindowForColumn(april, 0)
  assert.equal(first.level, 'week')
  assert.equal(first.key, '2026-03-29')
  // A coluna seguinte é a semana de 5 a 11 de abril.
  assert.equal(weekWindowForColumn(april, 1).key, '2026-04-05')
  // E a última é a de 26 de abril a 2 de maio.
  assert.equal(weekWindowForColumn(april, 4).key, '2026-04-26')
})

check('linha do tempo: a câmera leva a janela ao canvas e recorta as barras', () => {
  const rows = buildTimelineRows([
    baseTask({ id: 'c1', name: 'Longa', start_date: '2026-03-20', end_date: '2026-05-20' }),
  ])
  const scale = buildTimelineScale(rows, 1000)
  const usable = 1000 - TIMELINE_RIGHT_PADDING
  // A linha do tempo inteira: a câmera é a identidade.
  const whole = timelineCamera(scale, { level: 'months', key: null }, 1000)
  assert.equal(whole.k, 1)
  assert.equal(whole.xf, 0)
  // O mês: começa no zero e ocupa a largura útil.
  const april = scale.months.find((month) => month.key === '2026-04')
  assert.ok(april)
  const month = timelineCamera(scale, { level: 'month', key: '2026-04' }, 1000)
  assert.equal(month.xf, april.x)
  assert.equal(Math.round((april.x + april.width - month.xf) * month.k), Math.round(usable))
  // Uma data antes da janela é cortada no zero; depois, na borda.
  assert.equal(xInCamera(scale, month, '2026-03-01'), 0)
  assert.ok(Math.abs(xInCamera(scale, month, '2026-05-01') - usable) < 0.001)
  // A semana: os sete dias ocupam o canvas.
  const week = timelineCamera(scale, { level: 'week', key: '2026-04-05' }, 1000)
  assert.equal(Math.round(xInCamera(scale, week, '2026-04-05')), 0)
  assert.ok(Math.abs(xInCamera(scale, week, '2026-04-12') - usable) < 0.001)
  // No meio do caminho, a câmera está entre as duas.
  const middle = cameraBetween(whole, month, 0.5)
  assert.ok(middle.xf > whole.xf && middle.xf < month.xf)
  assert.ok(middle.k > whole.k && middle.k < month.k)
  // E o caminho completo chega ao destino.
  const end = cameraBetween(whole, month, 1)
  assert.equal(end.xf, month.xf)
  assert.equal(end.k, month.k)
})

check('linha do tempo: a janela só mostra as atividades que a atravessam', () => {
  const rows = buildTimelineRows([
    baseTask({ id: 'w1', name: 'Antes', start_date: '2026-03-20', end_date: '2026-04-10' }),
    baseTask({ id: 'w2', name: 'Dentro', start_date: '2026-04-05', end_date: '2026-04-20' }),
    baseTask({ id: 'w3', name: 'Depois', start_date: '2026-05-10', end_date: '2026-05-20' }),
  ])
  const scale = buildTimelineScale(rows, 1000)
  // Na linha do tempo inteira, todas.
  assert.deepEqual(rowsInWindow(scale, rows, { level: 'months', key: null }), ['w1', 'w2', 'w3'])
  // Em abril: as duas que o atravessam.
  assert.deepEqual(rowsInWindow(scale, rows, { level: 'month', key: '2026-04' }), ['w1', 'w2'])
  // Na semana de 5 a 11 de abril: as duas.
  assert.deepEqual(rowsInWindow(scale, rows, { level: 'week', key: '2026-04-05' }), ['w1', 'w2'])
  // Na semana de 12 a 18 de abril: só a segunda.
  assert.deepEqual(rowsInWindow(scale, rows, { level: 'week', key: '2026-04-12' }), ['w2'])
})

check('linha do tempo: o cabeçalho mostra meses, semanas e dias', () => {
  const rows = buildTimelineRows([
    baseTask({ id: 'h1', name: 'Longa', start_date: '2026-03-20', end_date: '2026-05-20' }),
  ])
  const scale = buildTimelineScale(rows, 1000)
  const whole = timelineCamera(scale, { level: 'months', key: null }, 1000)
  // A linha do tempo: cada mês traz o próprio rótulo e as suas semanas.
  const slots = buildTimelineSlots(scale, whole, { level: 'months', key: null })
  assert.equal(slots.filter((slot) => slot.kind === 'month').length, scale.months.length)
  const expectedWeeks = scale.months.reduce(
    (total, month) => total + calendarWeeksOfMonth(month.year, month.month).length,
    0,
  )
  assert.equal(slots.filter((slot) => slot.kind === 'week').length, expectedWeeks)
  // O mês em foco: o contexto e as semanas de abril (cinco: a primeira vem
  // de março).
  const monthSlots = buildTimelineSlots(scale, whole, { level: 'month', key: '2026-04' })
  assert.equal(monthSlots.length, 6)
  assert.equal(monthSlots[0].kind, 'month')
  assert.equal(monthSlots[0].row, 0)
  assert.deepEqual(monthSlots.slice(1).map((slot) => slot.label), ['W1', 'W2', 'W3', 'W4', 'W5'])
  // Cada coluna cobre os dias do mês que estão naquela semana.
  assert.deepEqual(monthSlots.slice(1).map((slot) => slot.startISO), [
    '2026-04-01',
    '2026-04-05',
    '2026-04-12',
    '2026-04-19',
    '2026-04-26',
  ])
  assert.deepEqual(monthSlots.slice(1).map((slot) => slot.endISO), [
    '2026-04-04',
    '2026-04-11',
    '2026-04-18',
    '2026-04-25',
    '2026-04-30',
  ])
  // A semana: o contexto e os sete dias, de domingo a sábado.
  const weekSlots = buildTimelineSlots(scale, whole, { level: 'week', key: '2026-04-05' })
  assert.equal(weekSlots.length, 8)
  assert.equal(weekSlots[0].row, 0)
  const days = weekSlots.slice(1)
  assert.deepEqual(
    days.map((slot) => slot.startISO),
    [
      '2026-04-05',
      '2026-04-06',
      '2026-04-07',
      '2026-04-08',
      '2026-04-09',
      '2026-04-10',
      '2026-04-11',
    ],
  )
  assert.equal(days[0].label, 'dom 5')
  assert.equal(days[6].label, 'sáb 11')
})

check('linha de tempo: a coluna da semana começa no dia exato', () => {
  const rows = buildTimelineRows([
    baseTask({ id: 'k1', name: 'Longa', start_date: '2026-03-20', end_date: '2026-05-20' }),
  ])
  const scale = buildTimelineScale(rows, 1000)
  const whole = timelineCamera(scale, { level: 'months', key: null }, 1000)
  const april = scale.months.find((month) => month.key === '2026-04')
  assert.ok(april)
  const weeks = buildTimelineSlots(scale, whole, { level: 'month', key: '2026-04' }).slice(1)
  for (let index = 0; index < weeks.length; index += 1) {
    const week = weeks[index]
    // A divisoria da coluna cai no dia em que a semana comeca.
    assert.ok(Math.abs(week.baseX - xOfDate(scale, week.startISO)) < 0.001)
    if (index > 0) {
      // E a coluna anterior termina onde esta comeca: nao ha furo nem sobra.
      const previous = weeks[index - 1]
      assert.ok(Math.abs(previous.baseX + previous.baseWidth - week.baseX) < 0.001)
    }
  }
  // A ultima coluna termina na borda do mes.
  const last = weeks[weeks.length - 1]
  assert.ok(Math.abs(last.baseX + last.baseWidth - (april.x + april.width)) < 0.001)
})

check('linha de tempo: a etiqueta fica na data da barra, mesmo com a barra cortada', () => {
  const rows = buildTimelineRows([
    baseTask({ id: 'r1', name: 'Antes', start_date: '2026-02-01', end_date: '2026-04-10' }),
  ])
  const scale = buildTimelineScale(rows, 1000)
  const month = timelineCamera(scale, { level: 'month', key: '2026-03' }, 1000)
  // A barra comeca antes do mes: no canvas ela e cortada na borda.
  assert.equal(xInCamera(scale, month, '2026-02-01'), 0)
  // Mas a posicao sem recorte continua na barra inteira: a etiqueta de setor
  // aponta para a mesma data em qualquer visao.
  assert.ok(xInCameraRaw(scale, month, '2026-02-01') < 0)
  assert.ok(
    Math.abs(xInCameraRaw(scale, month, '2026-04-11') - xInCameraRaw(scale, month, '2026-04-10')) > 0,
  )
})

console.log('Todos os ' + passed + ' grupos de testes de domínio passaram.')
