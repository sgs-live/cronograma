import { supabase } from '@/lib/supabase'
import type { GroupRow } from '@/types/domain'

/** Lista os grupos do cronograma, na ordem de exibição. */
export async function listGroups(projectId: string): Promise<GroupRow[]> {
  const { data, error } = await supabase
    .from('task_groups')
    .select('*')
    .eq('project_id', projectId)
    .order('position', { ascending: true })
    .order('created_at', { ascending: true })

  if (error) throw error
  return data ?? []
}

/** Cria um grupo com nome e cor próprios. */
export async function createGroup(
  projectId: string,
  input: { name: string; color: string; position: number },
): Promise<GroupRow> {
  const { data, error } = await supabase
    .from('task_groups')
    .insert({
      project_id: projectId,
      name: input.name.trim(),
      color: input.color,
      position: input.position,
    })
    .select('*')
    .single()

  if (error) throw error
  return data
}

/** Altera nome, cor ou posição de um grupo. */
export async function updateGroup(
  groupId: string,
  patch: { name?: string; color?: string; position?: number },
): Promise<GroupRow> {
  const payload: { name?: string; color?: string; position?: number } = {}
  if (patch.name !== undefined) payload.name = patch.name.trim()
  if (patch.color !== undefined) payload.color = patch.color
  if (patch.position !== undefined) payload.position = patch.position

  const { data, error } = await supabase
    .from('task_groups')
    .update(payload)
    .eq('id', groupId)
    .select('*')
    .single()

  if (error) throw error
  return data
}

/** Exclui um grupo; as atividades que pertenciam a ele ficam sem grupo. */
export async function deleteGroup(groupId: string): Promise<void> {
  const { error } = await supabase.from('task_groups').delete().eq('id', groupId)
  if (error) throw error
}
