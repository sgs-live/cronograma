import assert from 'node:assert/strict'
import { buildSvarLinks, buildSvarTasks } from '../src/features/gantt/svar/mapping'
import { buildCompositionDataset, groupNodeId, taskNodeId } from '../src/features/gantt/svar/compositionMapping'
import { COMPOSITION_COLUMNS, hasFlexibleColumnLast } from '../src/features/gantt/svar/columns'
import { applyIndentTask, applyMovePeriod, applyMoveTask, applyReparentTask, applyResizePeriod, collectSubtreeIds, computeEffectiveProgress, computeEffectiveRanges, listParentCandidates, nextPosition, planTaskDeletion, sortTasksParentsFirst } from '../src/domain/tasks'
import { NEUTRAL_TASK_COLOR } from '../src/domain/colors'
import { hasDependency, wouldCreateDependencyCycle } from '../src/domain/dependencies'
import { normalizeResponsibleName } from '../src/domain/responsible'
import { executionStatus } from '../src/domain/taskStatus'
import { addDays, addDaysISO, formatISODate, parseISODate, svarDateToISO, todayISO } from '../src/lib/dates'
import {
  TIMELINE_RIGHT_PADDING,
  buildTimelineRows,
  buildTimelineScale,
  buildVisibleLinks,
  findLinkTarget,
  fitTimelineRows,
  lightenColor,
  xOfDate,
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
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
  ...over,
})

// ---------- Datas ----------
check('datas: utilitários sem fuso', () => {
  assert.equal(formatISODate(addDays(parseISODate('2026-01-31'), 1)), '2026-02-01')
  assert.equal(addDaysISO('2026-03-01', -1), '2026-02-28')
  assert.equal(svarDateToISO(new Date(2026, 4, 10)), '2026-05-10')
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

check('mapeamento: resumo, tarefas, marcos e datas (composição em SVAR)', () => {
  const svar = buildSvarTasks(tasks, new Set(['p1']))
  assert.equal(svar.length, 5)
  const sp1 = svar.find((t) => t.id === 'p1')!
  assert.equal(sp1.type, 'summary')
  assert.equal(sp1.open, false)
  // O resumo preserva o período próprio (2026-01-01..2026-01-02) e o expande
  // para abranger as subtarefas (início 2026-01-05, fim 2026-01-20).
  assert.equal(formatISODate(sp1.start as Date), '2026-01-01')
  assert.equal(formatISODate(sp1.end as Date), '2026-01-21')
  const st1 = svar.find((t) => t.id === 't1')!
  assert.equal(st1.type, 'task')
  assert.equal(formatISODate(st1.end as Date), '2026-01-10')
  assert.equal(st1.parent, 'p1')
  const sm1 = svar.find((t) => t.id === 'm1')!
  assert.equal(sm1.type, 'milestone')
  assert.equal(formatISODate(sm1.start as Date), '2026-01-20')
  assert.equal(sm1.end, undefined)
  assert.equal(svar.find((t) => t.id === 'r1')!.parent, undefined)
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
  const svar = buildSvarTasks(rollupTasks, new Set())
  const svarParent = svar.find((t) => t.id === 'rp')!
  assert.equal(svarParent.type, 'summary')
  assert.equal(formatISODate(svarParent.start as Date), '2026-10-26')
  assert.equal(formatISODate(svarParent.end as Date), '2027-01-16')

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
  assert.equal(buildSvarLinks(deps)[0].type, 'e2s')
})

// ---------- Composições ----------
check('composição: grupos, namespace, visibilidade, cores, dependências internas e recolhimento', () => {
  const tasksA: TaskRow[] = [
    baseTask({ id: 'a1', project_id: 'A', name: 'A tarefa 1', start_date: '2026-02-01', end_date: '2026-02-05', color: '#dc2626' }),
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
  const ds = buildCompositionDataset(sources, new Set())
  assert.equal(ds.tasks.length, 6)
  const ids = ds.tasks.map((t) => String(t.id))
  assert.ok(ids.indexOf(groupNodeId('A')) < ids.indexOf(taskNodeId('A', 'a1')))
  assert.ok(ids.indexOf(taskNodeId('A', 'a3')) < ids.indexOf(groupNodeId('B')))
  assert.ok(!ds.tasks.some((t) => t.id === groupNodeId('C')))
  assert.ok(!ds.tasks.some((t) => t.id === groupNodeId('D')))
  const a1 = ds.tasks.find((t) => t.id === taskNodeId('A', 'a1'))!
  assert.equal(a1.parent, groupNodeId('A'))
  assert.equal(a1.type, 'summary')
  const a2 = ds.tasks.find((t) => t.id === taskNodeId('A', 'a2'))!
  assert.equal(a2.parent, taskNodeId('A', 'a1'))
  assert.equal(formatISODate(a2.end as Date), '2026-02-04')
  const a3 = ds.tasks.find((t) => t.id === taskNodeId('A', 'a3'))!
  assert.equal(a3.type, 'milestone')
  const gA = ds.tasks.find((t) => t.id === groupNodeId('A'))!
  assert.equal(formatISODate(gA.start as Date), '2026-02-01')
  assert.equal(formatISODate(gA.end as Date), '2026-02-11')
  assert.equal(ds.links.length, 1)
  assert.equal(ds.links[0].source, taskNodeId('A', 'a2'))
  assert.equal(ds.links[0].target, taskNodeId('A', 'a3'))
  assert.ok(ds.colorStyle.includes('[data-task-id="' + groupNodeId('A') + '"]{background-color:#2563eb;}'))
  // Atividade sem grupo: vale a cor do cronograma.
  assert.ok(
    ds.colorStyle.includes(
      '[data-task-id="' + taskNodeId('A', 'a2') + '"]{background-color:rgba(37, 99, 235, 0.28);',
    ),
    'na composição, atividade sem grupo usa a cor do cronograma',
  )
  // Atividade do grupo: parte pendente translúcida e parte concluída sólida.
  assert.ok(
    ds.colorStyle.includes(
      '[data-task-id="' + taskNodeId('A', 'a1') + '"]{background-color:rgba(220, 38, 38, 0.28);',
    ),
    'na composição, a parte pendente usa a cor do grupo translúcida',
  )
  assert.ok(
    ds.colorStyle.includes(
      '[data-task-id="' + taskNodeId('A', 'a1') + '"] .wx-progress-percent{background-color:#dc2626;}',
    ),
    'na composição, a parte concluída usa a cor do grupo sólida',
  )
  const ds2 = buildCompositionDataset(sources, new Set([groupNodeId('A'), taskNodeId('A', 'a1')]))
  assert.equal(ds2.tasks.find((t) => t.id === groupNodeId('A'))!.open, false)
  assert.equal(ds2.tasks.find((t) => t.id === taskNodeId('A', 'a1'))!.open, false)
  assert.equal(ds2.tasks.find((t) => t.id === groupNodeId('B'))!.open, true)
})

// ---------- Grade (colunas do SVAR) ----------
check('grade: a coluna flexível da composição é sempre a última', () => {
  // O SVAR entrega toda a largura em sobra para a coluna com flexgrow. Se ela
  // não for a última, as bordas das colunas à direita dela não acompanham o
  // arraste (a coluna flexível cresce no lugar e leva a borda junto).
  assert.ok(
    hasFlexibleColumnLast(COMPOSITION_COLUMNS),
    'COMPOSITION_COLUMNS deve ter a coluna flexível na última posição',
  )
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
    responsible_name: 'Bob Johnson',
    position: 0,
  }),
  baseTask({
    id: 'b1a',
    parent_id: 'b1',
    name: 'Levantar requisitos',
    start_date: '2026-01-05',
    end_date: '2026-01-20',
    progress: 60,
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
    responsible_name: 'Anne Hopkins',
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
  // A tarefa mostra o responsável; a subtarefa não mostra rótulo.
  assert.equal(rows[0].label, 'Bob Johnson')
  assert.equal(rows[1].label, null)
  assert.equal(rows[3].label, 'Anne Hopkins')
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
  const links = buildVisibleLinks(
    [
      { id: 'd1', predecessor_id: 'b1a', successor_id: 'b1b' },
      { id: 'd2', predecessor_id: 'b1a', successor_id: 'inexistente' },
    ],
    rows,
  )
  assert.deepEqual(links.map((link) => link.id), ['d1'])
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
// ---------- Responsável ----------
check('responsável: vazio vira NULL (o banco recusa string vazia)', () => {
  // O banco aceita NULL ou um texto de 1 a 200 caracteres: string vazia viola
  // a restrição e derruba o salvamento da atividade e das dependências.
  assert.equal(normalizeResponsibleName(''), null)
  assert.equal(normalizeResponsibleName('   '), null)
  assert.equal(normalizeResponsibleName(null), null)
  assert.equal(normalizeResponsibleName(undefined), null)
  assert.equal(normalizeResponsibleName('  Bob Johnson '), 'Bob Johnson')
})

// ---------- Status da execução ----------
check('status: o selo da execução deriva do progresso', () => {
  assert.equal(executionStatus(0).label, 'Não iniciada')
  assert.equal(executionStatus(45).label, 'Em andamento')
  assert.equal(executionStatus(99).label, 'Em andamento')
  assert.equal(executionStatus(100).label, 'Concluída')
  assert.equal(executionStatus(100).className, 'tdm-status-done')
})

// ---------- Alvo do elo de dependência ----------
check('elo: o alvo aceita o dropped perto da barra mesmo em barras curtas', () => {
  const boxes = [
    { id: 'b1', x: 100, width: 300, y: 0, height: 46 },
    { id: 'b1a', x: 100, width: 30, y: 46, height: 26 },
    { id: 'b1b', x: 140, width: 30, y: 72, height: 26 },
  ]

  // Dentro da barra: alvo imediato.
  assert.equal(findLinkTarget(boxes, 150, 80), 'b1b')
  // Perto da barra (barras de poucos dias são difíceis de acertar).
  assert.equal(findLinkTarget(boxes, 175, 82), 'b1b')
  assert.equal(findLinkTarget(boxes, 110, 55), 'b1a')
  // Longe demais: não há alvo.
  assert.equal(findLinkTarget(boxes, 400, 82), null)
  // Linha muito distante na vertical: não há alvo.
  assert.equal(findLinkTarget(boxes, 150, 300), null)
  // Fora de qualquer linha: não há alvo.
  assert.equal(findLinkTarget([], 150, 80), null)
})

console.log('Todos os ' + passed + ' grupos de testes de domínio passaram.')
