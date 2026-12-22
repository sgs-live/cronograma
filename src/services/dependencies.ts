import { supabase } from '@/lib/supabase'
import type { DependencyRow } from '@/types/domain'

export type DependencyWrite = Pick<
  DependencyRow,
  'id' | 'project_id' | 'predecessor_id' | 'successor_id' | 'type' | 'lag'
>

export async function listDependencies(projectId: string): Promise<DependencyRow[]> {
  const { data, error } = await supabase
    .from('dependencies')
    .select('*')
    .eq('project_id', projectId)
    .order('created_at', { ascending: true })

  if (error) throw error
  return data ?? []
}

export async function upsertDependencies(dependencies: DependencyWrite[]): Promise<void> {
  if (dependencies.length === 0) return
  const { error } = await supabase.from('dependencies').upsert(dependencies, { onConflict: 'id' })
  if (error) throw error
}

export async function deleteDependencies(ids: string[]): Promise<void> {
  if (ids.length === 0) return
  const { error } = await supabase.from('dependencies').delete().in('id', ids)
  if (error) throw error
}
