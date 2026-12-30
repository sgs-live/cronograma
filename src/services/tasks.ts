import { supabase } from '@/lib/supabase'
import type { TaskRow } from '@/types/domain'

export type TaskWrite = Pick<
  TaskRow,
  | 'id'
  | 'project_id'
  | 'parent_id'
  | 'name'
  | 'description'
  | 'start_date'
  | 'end_date'
  | 'progress'
  | 'color'
  | 'position'
  | 'is_milestone'
  | 'responsible_name'
  | 'sector_name'
>

export async function listTasks(projectId: string): Promise<TaskRow[]> {
  const { data, error } = await supabase
    .from('tasks')
    .select('*')
    .eq('project_id', projectId)
    .order('position', { ascending: true })
    .order('created_at', { ascending: true })

  if (error) throw error
  return data ?? []
}

/**
 * Atividades de todos os cronogramas, para a tela inicial.
 *
 * Uma unica consulta alimenta o card: a arvore da aba "Atividades", a
 * miniatura da linha do tempo e o periodo e o progresso do cronograma.
 *
 * A descricao nao vem: os cards nao a exibem. O resto e o mesmo formato de
 * linha do quadro, para o dominio (buildTimelineRows, computeEffectiveRanges,
 * computeEffectiveProgress) ser reaproveitado sem adaptacao.
 */
const HOME_TASK_COLUMNS =
  'id, project_id, parent_id, name, start_date, end_date, progress, color, position, is_milestone, responsible_name, sector_name, created_at'

export async function listHomeTasks(): Promise<TaskRow[]> {
  const { data, error } = await supabase
    .from('tasks')
    .select(HOME_TASK_COLUMNS)
    .order('position', { ascending: true })

  if (error) throw error
  return (data ?? []).map((row) => ({
    ...(row as Omit<TaskRow, 'description' | 'updated_at'>),
    description: '',
    updated_at: (row as { created_at: string }).created_at,
  })) as TaskRow[]
}

export async function upsertTasks(tasks: TaskWrite[]): Promise<void> {
  if (tasks.length === 0) return
  const { error } = await supabase.from('tasks').upsert(tasks, { onConflict: 'id' })
  if (error) throw error
}

export async function deleteTasks(ids: string[]): Promise<void> {
  if (ids.length === 0) return
  const { error } = await supabase.from('tasks').delete().in('id', ids)
  if (error) throw error
}
