import assert from 'node:assert/strict'
import { applySvarTaskPatch, buildColorStyle, buildSvarLinks, buildSvarTasks } from '../src/features/gantt/svar/mapping'
import { buildCompositionDataset, groupNodeId, taskNodeId } from '../src/features/gantt/svar/compositionMapping'
import { BASE_COLUMNS, COMPOSITION_COLUMNS, buildScheduleColumns, hasFlexibleColumnLast } from '../src/features/gantt/svar/columns'
import { applyIndentTask, applyMoveTask, applyReparentTask, collectSubtreeIds, computeEffectiveRanges, listParentCandidates, nextPosition, planTaskDeletion, sortTasksParentsFirst } from '../src/domain/tasks'
import { buildGroupLabels, countTasksByGroup, indexGroups, NEUTRAL_GROUP_COLOR, taskColor, withAlpha } from '../src/domain/groups'
import { hasDependency, wouldCreateDependencyCycle } from '../src/domain/dependencies'
import { addDays, addDaysISO, formatISODate, parseISODate, svarDateToISO, todayISO } from '../src/lib/dates'
import type { DependencyRow, GroupRow, TaskRow } from '../src/types/domain'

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
  group_id: null,
  group_name: null,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
  ...over,
})

const baseGroup = (over: Partial<GroupRow>): GroupRow => ({
  id: 'G1',
  project_id: 'p',
  name: 'Grupo',
  color: '#16a34a',
  position: 0,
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
  baseTask({ id: 't1', parent_id: 'p1', name: 'Tarefa 1', position: 0, start_date: '2026-01-05', end_date: '2026-01-09', progress: 40, group_id: 'G1' }),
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
  // A cor vem do grupo da atividade: parte pendente translúcida e parte concluída sólida.
  assert.ok(
    buildColorStyle(tasks, [baseGroup({ id: 'G1' })]).includes(
      '.wx-bar[data-task-id="t1"]{background-color:rgba(22, 163, 74, 0.28);',
    ),
    'a parte pendente da barra usa a cor do grupo translúcida',
  )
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

  r = applyReparentTask(tasks, { id: 'r1', parentId: 't1' })
  assert.ok(r.ok)
  if (r.ok) {
    assert.equal(r.tasks.find((t) => t.id === 'r1')!.parent_id, 't1')
    assert.equal(r.tasks.find((t) => t.id === 'r1')!.position, 0)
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

check('hierarquia: candidatos a pai excluem a própria descendência e seguem a ordem da grade', () => {
  const all = listParentCandidates(tasks, null)
  assert.deepEqual(all.map((c) => c.id), ['p1', 't1', 't2', 'm1', 'r1'])
  assert.deepEqual(all.map((c) => c.depth), [0, 1, 1, 1, 0])

  // Exclui a atividade editada e tudo que está abaixo dela.
  const withoutP1 = listParentCandidates(tasks, 'p1')
  assert.deepEqual(withoutP1.map((c) => c.id), ['r1'])

  const withoutT1 = listParentCandidates(tasks, 't1')
  assert.deepEqual(withoutT1.map((c) => c.id), ['p1', 't2', 'm1', 'r1'])
})

check('cor: a cor vem do grupo, com a parte concluída sólida e a pendente translúcida', () => {
  const groups = [baseGroup({ id: 'G1', color: '#16a34a' }), baseGroup({ id: 'G2', color: '#0891b2' })]
  const index = indexGroups(groups)
  const colored: TaskRow[] = [
    baseTask({ id: 'a', name: 'Concluída', group_id: 'G1', progress: 100 }),
    baseTask({ id: 'b', name: 'Em andamento', group_id: 'G1', progress: 40 }),
    baseTask({ id: 'c', name: 'Por iniciar', group_id: 'G1', progress: 0 }),
    baseTask({ id: 'd', name: 'Outro grupo', group_id: 'G2', progress: 70 }),
    baseTask({ id: 'e', name: 'Sem grupo', progress: 0 }),
    baseTask({ id: 'm', name: 'Marco', group_id: 'G1', is_milestone: true }),
  ]

  const style = buildColorStyle(colored, groups)

  // A cor efetiva de cada atividade é a cor do seu grupo.
  assert.equal(taskColor(colored[0], index), '#16a34a')
  assert.equal(taskColor(colored[3], index), '#0891b2')
  assert.equal(taskColor(colored[4], index), NEUTRAL_GROUP_COLOR)

  // Parte pendente: a cor do grupo translúcida.
  assert.ok(
    style.includes('.wx-bar[data-task-id="a"]{background-color:rgba(22, 163, 74, 0.28);'),
    'a parte pendente usa a cor do grupo translúcida',
  )
  assert.ok(
    style.includes('.wx-bar[data-task-id="d"]{background-color:rgba(8, 145, 178, 0.28);'),
    'a parte pendente da atividade do outro grupo usa a cor translúcida do grupo',
  )
  // Atividade sem grupo usa a cor neutra.
  assert.ok(
    style.includes('.wx-bar[data-task-id="e"]{background-color:' + withAlpha(NEUTRAL_GROUP_COLOR, 0.28) + ';'),
    'atividade sem grupo usa a cor neutra',
  )

  // Parte concluída: a cor do grupo sólida.
  assert.ok(
    style.includes('.wx-bar[data-task-id="a"] .wx-progress-percent{background-color:#16a34a;}'),
    'a parte concluída usa a cor do grupo sólida',
  )
  assert.ok(
    style.includes('.wx-bar[data-task-id="d"] .wx-progress-percent{background-color:#0891b2;}'),
    'a parte concluída do outro grupo usa a cor sólida do grupo',
  )

  // Marcos não têm progresso: usam a cor sólida.
  assert.ok(
    style.includes('.wx-bar[data-task-id="m"]{background-color:#16a34a;'),
    'o marco usa a cor do grupo sólida',
  )
  assert.ok(
    !style.includes('.wx-bar[data-task-id="m"] .wx-progress-percent'),
    'o marco não tem parte concluída',
  )
})

check('grupos: rótulos, contagem por grupo e independência entre grupo e hierarquia', () => {
  const groups = [baseGroup({ id: 'G1', name: 'Bot de Restrição', color: '#16a34a' }), baseGroup({ id: 'G2', name: 'Extensão Renajud', color: '#0891b2' })]
  const index = indexGroups(groups)
  const grouped: TaskRow[] = [
    baseTask({ id: 'g', name: 'Pai', group_id: 'G1' }),
    baseTask({ id: 'g1', parent_id: 'g', name: 'Especificacao', group_id: 'G1' }),
    baseTask({ id: 'g2', parent_id: 'g', name: 'Homologacao', group_id: 'G2' }),
    baseTask({ id: 'x', name: 'Outra' }),
  ]

  const labels = buildGroupLabels(grouped, index)
  assert.equal(labels.get('g'), 'Bot de Restrição')
  assert.equal(labels.get('g2'), 'Extensão Renajud')
  assert.equal(labels.get('x'), '')

  const counts = countTasksByGroup(grouped)
  assert.equal(counts.get('G1'), 2)
  assert.equal(counts.get('G2'), 1)

  // Excluir o pai mantendo as filhas: elas sobem de nível e mantêm o próprio grupo.
  const plan = planTaskDeletion(grouped, ['g'], 'promote')
  assert.deepEqual(plan.removedIds, ['g'])
  assert.equal(plan.tasks.find((t) => t.id === 'g1')!.parent_id, null)
  assert.equal(plan.tasks.find((t) => t.id === 'g1')!.group_id, 'G1')
  assert.equal(plan.tasks.find((t) => t.id === 'g2')!.group_id, 'G2')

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
    baseTask({ id: 'a1', project_id: 'A', name: 'A tarefa 1', start_date: '2026-02-01', end_date: '2026-02-05', group_id: 'GA' }),
    baseTask({ id: 'a2', project_id: 'A', parent_id: 'a1', name: 'A subtarefa', start_date: '2026-02-02', end_date: '2026-02-03' }),
    baseTask({ id: 'a3', project_id: 'A', name: 'A marco', start_date: '2026-02-10', end_date: '2026-02-10', is_milestone: true }),
  ]
  const depsA: DependencyRow[] = [
    { id: 'dA', project_id: 'A', predecessor_id: 'a2', successor_id: 'a3', type: 'FS', lag: 0, created_at: '' },
  ]
  const tasksB: TaskRow[] = [baseTask({ id: 'b1', project_id: 'B', name: 'B tarefa', start_date: '2026-01-20', end_date: '2026-01-25' })]
  const groupsA: GroupRow[] = [baseGroup({ id: 'GA', project_id: 'A', name: 'Grupo A', color: '#dc2626' })]
  const sources = [
    { projectId: 'A', projectName: 'Projeto A', color: '#2563eb', visible: true, tasks: tasksA, dependencies: depsA, groups: groupsA },
    { projectId: 'B', projectName: 'Projeto B', color: '#16a34a', visible: true, tasks: tasksB, dependencies: [], groups: [] },
    { projectId: 'C', projectName: 'Projeto C', color: '#d97706', visible: false, tasks: [baseTask({ id: 'c1', project_id: 'C' })], dependencies: [], groups: [] },
    { projectId: 'D', projectName: 'Vazio', color: '#7c3aed', visible: true, tasks: [], dependencies: [], groups: [] },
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
check('grade: a coluna flexível é sempre a última', () => {
  // O SVAR entrega toda a largura em sobra para a coluna com flexgrow. Se ela
  // não for a última, as bordas das colunas à direita dela não acompanham o
  // arraste (a coluna flexível cresce no lugar e leva a borda junto).
  assert.ok(hasFlexibleColumnLast(BASE_COLUMNS), 'BASE_COLUMNS deve ter a coluna flexível na última posição')
  assert.ok(
    hasFlexibleColumnLast(COMPOSITION_COLUMNS),
    'COMPOSITION_COLUMNS deve ter a coluna flexível na última posição',
  )
  const schedule = buildScheduleColumns(new Map([['t1', 'Grupo A']]))
  assert.ok(hasFlexibleColumnLast(schedule), 'a grade do editor deve ter a coluna flexível na última posição')
  assert.equal(schedule[0].id, 'group')
  assert.equal(schedule[schedule.length - 1].id, 'progress')
  for (const column of schedule.slice(0, -1)) {
    assert.equal(
      Boolean(column.flexgrow),
      false,
      'somente a última coluna pode ser flexível, mas ' + column.id + ' é flexível',
    )
  }
  const getter = schedule[0].getter as unknown as (row: { id: string }) => string
  assert.equal(getter({ id: 't1' }), 'Grupo A', 'a coluna Grupo resolve o rótulo pelo id da linha')
  assert.equal(getter({ id: 't9' }), '', 'a coluna Grupo devolve texto vazio para linha sem grupo')
})

console.log('Todos os ' + passed + ' grupos de testes de domínio passaram.')
