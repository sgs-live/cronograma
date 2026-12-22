import { supabase } from '@/lib/supabase'
import type { ProjectRole, ProjectRow, ProjectWithOwner } from '@/types/domain'

const PROJECT_LIST_COLUMNS =
  'id, owner_id, name, description, settings, created_at, updated_at, owner:profiles!projects_owner_id_fkey(id, display_name, email)'

function normalizeOwner(owner: unknown): ProjectWithOwner['owner'] {
  if (Array.isArray(owner)) {
    return (owner[0] as ProjectWithOwner['owner']) ?? null
  }
  return (owner as ProjectWithOwner['owner']) ?? null
}

export async function listProjects(): Promise<ProjectWithOwner[]> {
  const { data, error } = await supabase
    .from('projects')
    .select(PROJECT_LIST_COLUMNS)
    .order('updated_at', { ascending: false })

  if (error) throw error
  return (data ?? []).map((row) => {
    const record = row as unknown as Omit<ProjectWithOwner, 'owner'> & { owner: unknown }
    return { ...record, owner: normalizeOwner(record.owner) }
  })
}

export async function getProject(projectId: string): Promise<ProjectWithOwner | null> {
  const { data, error } = await supabase
    .from('projects')
    .select(PROJECT_LIST_COLUMNS)
    .eq('id', projectId)
    .maybeSingle()

  if (error) throw error
  if (!data) return null
  const record = data as unknown as Omit<ProjectWithOwner, 'owner'> & { owner: unknown }
  return { ...record, owner: normalizeOwner(record.owner) }
}

/** Projetos em que o usuário possui autorização ativa de edição. */
export async function listSharedProjectIds(userId: string): Promise<string[]> {
  const { data, error } = await supabase
    .from('project_editors')
    .select('project_id')
    .eq('user_id', userId)
    .is('revoked_at', null)

  if (error) throw error
  return (data ?? []).map((row) => row.project_id)
}

export async function createProject(
  input: { name: string; description: string },
  ownerId: string,
): Promise<ProjectRow> {
  const { data, error } = await supabase
    .from('projects')
    .insert({
      owner_id: ownerId,
      name: input.name.trim(),
      description: input.description.trim(),
    })
    .select('*')
    .single()

  if (error) throw error
  return data
}

export async function updateProject(
  projectId: string,
  patch: { name?: string; description?: string },
): Promise<ProjectRow> {
  const payload: { name?: string; description?: string } = {}
  if (patch.name !== undefined) payload.name = patch.name.trim()
  if (patch.description !== undefined) payload.description = patch.description.trim()

  const { data, error } = await supabase
    .from('projects')
    .update(payload)
    .eq('id', projectId)
    .select('*')
    .single()

  if (error) throw error
  return data
}

export async function deleteProject(projectId: string): Promise<void> {
  const { error } = await supabase.from('projects').delete().eq('id', projectId)
  if (error) throw error
}

export async function fetchProjectRole(projectId: string, userId: string, ownerId: string | undefined): Promise<ProjectRole> {
  if (ownerId && ownerId === userId) return 'owner'
  const { data, error } = await supabase.rpc('is_project_editor', { p_project_id: projectId })
  if (error) throw error
  return data ? 'editor' : 'viewer'
}

export function translateProjectError(err: unknown): string {
  const message =
    typeof err === 'object' && err !== null && 'message' in err && typeof (err as { message: unknown }).message === 'string'
      ? (err as { message: string }).message
      : ''
  if (message.includes('project_not_found')) return 'Cronograma não encontrado. Ele pode ter sido excluído.'
  if (message.includes('not_authenticated')) return 'Sessão expirada. Entre novamente.'
  if (message.toLowerCase().includes('row-level security')) {
    return 'Você não tem permissão para realizar esta operação.'
  }
  return 'Não foi possível concluir a operação. Verifique sua conexão e tente novamente.'
}

/**
 * Duplica um cronograma (metadados, tarefas, hierarquia e dependências) em uma
 * operação atômica no banco. A cópia pertence ao usuário autenticado e não herda editores.
 */
export async function duplicateProject(projectId: string): Promise<string> {
  const { data, error } = await supabase.rpc('duplicate_project', { p_project_id: projectId })
  if (error) throw new Error(translateProjectError(error))
  if (!data) throw new Error('Não foi possível duplicar o cronograma.')
  return data
}
