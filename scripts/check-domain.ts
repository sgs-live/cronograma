import assert from 'node:assert/strict'
import { applySvarTaskPatch, buildColorStyle, buildSvarLinks, buildSvarTasks } from '../src/features/gantt/svar/mapping'
import { buildCompositionDataset, groupNodeId, taskNodeId } from '../src/features/gantt/svar/compositionMapping'
import { applyIndentTask, applyMoveTask, collectSubtreeIds, computeEffectiveRanges, nextPosition, sortTasksParentsFirst } from '../src/domain/tasks'
import { hasDependency, wouldCreateDependencyCycle } from '../src/domain/dependencies'
import { addDays, addDaysISO, formatISODate, parseISODate, svarDateToISO, todayISO } from '../src/lib/dates'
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
  baseTask({ id: 't1', parent_id: 'p1', name: 'Tarefa 1', position: 0, start_date: '2026-01-05', end_date: '2026-01-09', progress: 40, color: '#2563eb' }),
  baseTask({ id: 't2', parent_id: 'p1', name: 'Tarefa 2', position: 1, start_date: '2026-01-12', end_date: '2026-01-15' }),
  baseTask({ id: 'm1', parent_id: 'p1', name: 'Marco', position: 2, start_date: '2026-01-20', end_date: '2026-01-20', is_milestone: true }),
  baseTask({ id: 'r1', name: 'Raiz', position: 1, start_date: '2026-02-01', end_date: '2026-02-03', progress: 100 }),
]

check('mapeamento: resumo, tarefas, marcos, datas e cores', () => {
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
  assert.ok(buildColorStyle(tasks).includes('[data-task-id="t1"]{background-color:#2563eb;'))
})

check('mapeamento: patch de update-task (arrastar, redimensionar, progresso, texto, resumo, marco)', () => {
  const t1 = tasks.find((t) => t.id === 't1')!
  const dragged = applySvarTaskPatch(t1, { start: parseISODate('2026-01-06'), end: parseISODate('2026-01-10') }, false)!
  assert.equal(dragged.start_date, '2026-01-06')
  assert.equal(dragged.end_date, '2026-01-09')
  const resized = applySvarTaskPatch(t1, { start: parseISODate('2026-01-05'), end: parseISODate('2026-01-12') }, false)!
  assert.equal(resized.end_date, '2026-01-11')
  assert.equal(applySvarTaskPatch(t1, { progress: 150 }, false)!.progress, 100)
  assert.equal(applySvarTaskPatch(t1, { progress: -5 }, false)!.progress, 0)
  assert.equal(applySvarTaskPatch(t1, { text: '  Novo nome  ' }, false)!.name, 'Novo nome')
  assert.equal(applySvarTaskPatch(t1, { text: '   ' }, false), null)
  assert.equal(applySvarTaskPatch(t1, { text: t1.name }, false), null)
  const summary = applySvarTaskPatch(tasks[0], { start: parseISODate('2025-01-01'), end: parseISODate('2025-02-01'), progress: 55 }, true)!
  assert.equal(summary.start_date, '2026-01-01')
  assert.equal(summary.progress, 55)
  const m1 = tasks.find((t) => t.id === 'm1')!
  const movedMilestone = applySvarTaskPatch(m1, { start: parseISODate('2026-01-25') }, false)!
  assert.equal(movedMilestone.start_date, '2026-01-25')
  assert.equal(movedMilestone.end_date, '2026-01-25')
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
  assert.ok(ds.colorStyle.includes('[data-task-id="' + taskNodeId('A', 'a2') + '"]{background-color:#2563eb;'))
  assert.ok(ds.colorStyle.includes('[data-task-id="' + taskNodeId('A', 'a1') + '"]{background-color:#dc2626;'))
  const ds2 = buildCompositionDataset(sources, new Set([groupNodeId('A'), taskNodeId('A', 'a1')]))
  assert.equal(ds2.tasks.find((t) => t.id === groupNodeId('A'))!.open, false)
  assert.equal(ds2.tasks.find((t) => t.id === taskNodeId('A', 'a1'))!.open, false)
  assert.equal(ds2.tasks.find((t) => t.id === groupNodeId('B'))!.open, true)
})

console.log('Todos os ' + passed + ' grupos de testes de domínio passaram.')
