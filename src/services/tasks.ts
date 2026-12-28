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
