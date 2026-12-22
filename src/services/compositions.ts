import { supabase } from '@/lib/supabase'
import type { CompositionProjectRow, CompositionRow, CompositionWithOwner, ProjectRole } from '@/types/domain'

const COMPOSITION_COLUMNS =
  'id, owner_id, name, description, settings, created_at, updated_at, owner:profiles!compositions_owner_id_fkey(id, display_name, email), composition_projects(id, composition_id, project_id, display_order, color, visible, created_at, project:projects!composition_projects_project_id_fkey(id, name, owner_id))'

export const COMPOSITION_COLORS = [
  '#2563eb',
  '#16a34a',
  '#d97706',
  '#dc2626',
  '#7c3aed',
  '#0891b2',
  '#db2777',
  '#475569',
]

function normalizeOwner(owner: unknown): CompositionWithOwner['owner'] {
  if (Array.isArray(owner)) return (owner[0] as CompositionWithOwner['owner']) ?? null
  return (owner as CompositionWithOwner['owner']) ?? null
}

function normalizeProject(project: unknown): { id: string; name: string; owner_id: string } | null {
  const raw = Array.isArray(project) ? project[0] : project
  return (raw as { id: string; name: string; owner_id: string } | undefined) ?? null
}

function normalizeComposition(row: unknown): CompositionWithOwner {
  const record = row as Omit<CompositionWithOwner, 'owner' | 'composition_projects'> & {
    owner: unknown
    composition_projects: Array<Omit<CompositionWithOwner['composition_projects'][number], 'project'> & { project: unknown }> | null
  }
  const links = (record.composition_projects ?? [])
    .map((link) => ({ ...link, project: normalizeProject(link.project) }))
    .sort((a, b) => a.display_order - b.display_order)
  return { ...record, owner: normalizeOwner(record.owner), composition_projects: links }
}

export async function listCompositions(): Promise<CompositionWithOwner[]> {
  const { data, error } = await supabase
    .from('compositions')
    .select(COMPOSITION_COLUMNS)
    .order('updated_at', { ascending: false })
  if (error) throw error
  return (data ?? []).map(normalizeComposition)
}

export async function getComposition(compositionId: string): Promise<CompositionWithOwner | null> {
  const { data, error } = await supabase
    .from('compositions')
    .select(COMPOSITION_COLUMNS)
    .eq('id', compositionId)
    .maybeSingle()
  if (error) throw error
  return data ? normalizeComposition(data) : null
}

export async function listSharedCompositionIds(userId: string): Promise<string[]> {
  const { data, error } = await supabase
    .from('composition_editors')
    .select('composition_id')
    .eq('user_id', userId)
    .is('revoked_at', null)
  if (error) throw error
  return (data ?? []).map((row) => row.composition_id)
}

export function translateCompositionError(err: unknown): string {
  const message =
    typeof err === 'object' && err !== null && 'message' in err && typeof (err as { message: unknown }).message === 'string'
      ? (err as { message: string }).message
      : ''
  if (message.includes('composition_requires_two_projects')) return 'Selecione pelo menos dois cronogramas.'
  if (message.includes('project_not_found')) return 'Um dos cronogramas selecionados não foi encontrado.'
  if (message.includes('composition_not_found')) return 'Composição não encontrada.'
  if (message.includes('invalid_name')) return 'Informe um nome válido para a composição.'
  if (message.includes('not_authenticated')) return 'Sessão expirada. Entre novamente.'
  if (message.toLowerCase().includes('row-level security')) {
    return 'Você não tem permissão para alterar esta composição.'
  }
  return 'Não foi possível concluir a operação. Verifique sua conexão e tente novamente.'
}

export async function createComposition(input: {
  name: string
  description: string
  projectIds: string[]
}): Promise<string> {
  const { data, error } = await supabase.rpc('create_composition', {
    p_name: input.name.trim(),
    p_description: input.description.trim(),
    p_project_ids: input.projectIds,
  })
  if (error) throw new Error(translateCompositionError(error))
  if (!data) throw new Error('Não foi possível criar a composição.')
  return data
}

export async function updateComposition(
  compositionId: string,
  patch: { name?: string; description?: string },
): Promise<CompositionRow> {
  const payload: { name?: string; description?: string } = {}
  if (patch.name !== undefined) payload.name = patch.name.trim()
  if (patch.description !== undefined) payload.description = patch.description.trim()
  const { data, error } = await supabase
    .from('compositions')
    .update(payload)
    .eq('id', compositionId)
    .select('*')
    .single()
  if (error) throw error
  return data
}

export async function deleteComposition(compositionId: string): Promise<void> {
  const { error } = await supabase.from('compositions').delete().eq('id', compositionId)
  if (error) throw error
}

export async function addCompositionProject(input: {
  compositionId: string
  projectId: string
  displayOrder: number
  color: string
}): Promise<CompositionProjectRow> {
  const { data, error } = await supabase
    .from('composition_projects')
    .insert({
      composition_id: input.compositionId,
      project_id: input.projectId,
      display_order: input.displayOrder,
      color: input.color,
      visible: true,
    })
    .select('*')
    .single()
  if (error) throw error
  return data
}

export async function updateCompositionProject(
  linkId: string,
  patch: { color?: string; visible?: boolean; display_order?: number },
): Promise<void> {
  const { error } = await supabase.from('composition_projects').update(patch).eq('id', linkId)
  if (error) throw error
}

export async function removeCompositionProject(linkId: string): Promise<void> {
  const { error } = await supabase.from('composition_projects').delete().eq('id', linkId)
  if (error) throw error
}

export async function saveCompositionProjectOrder(links: Array<{ id: string; display_order: number }>): Promise<void> {
  for (const link of links) {
    const { error } = await supabase
      .from('composition_projects')
      .update({ display_order: link.display_order })
      .eq('id', link.id)
    if (error) throw error
  }
}

export async function fetchCompositionRole(
  compositionId: string,
  userId: string,
  ownerId: string | undefined,
): Promise<ProjectRole> {
  if (ownerId && ownerId === userId) return 'owner'
  const { data, error } = await supabase.rpc('is_composition_editor', { p_composition_id: compositionId })
  if (error) throw error
  return data ? 'editor' : 'viewer'
}
