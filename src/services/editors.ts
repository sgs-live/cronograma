import { supabase } from '@/lib/supabase'
import type { EditorEntry, GrantEditorResult } from '@/types/domain'

const EDITOR_ERRORS: Array<[string, string]> = [
  ['email_not_registered', 'Nenhuma conta cadastrada com este e-mail.'],
  ['cannot_grant_self', 'Você já é o proprietário deste cronograma.'],
  ['already_editor', 'Este usuário já possui autorização de edição.'],
  ['invalid_email', 'Informe um endereço de e-mail válido.'],
  ['not_project_owner', 'Apenas o proprietário pode gerenciar editores.'],
  ['not_composition_owner', 'Apenas o proprietário pode gerenciar editores.'],
  ['project_not_found', 'Cronograma não encontrado.'],
  ['composition_not_found', 'Composição não encontrada.'],
  ['not_authenticated', 'Sessão expirada. Entre novamente.'],
]

export function translateEditorError(message: string | undefined | null): string {
  if (!message) return 'Não foi possível concluir a operação. Tente novamente.'
  const normalized = message.toLowerCase()
  for (const [code, text] of EDITOR_ERRORS) {
    if (normalized.includes(code)) return text
  }
  return 'Não foi possível concluir a operação. Tente novamente.'
}

export async function listProjectEditors(projectId: string): Promise<EditorEntry[]> {
  const { data, error } = await supabase.rpc('list_project_editors', { p_project_id: projectId })
  if (error) throw new Error(translateEditorError(error.message))
  return data ?? []
}

export async function grantProjectEditor(projectId: string, email: string): Promise<GrantEditorResult> {
  const { data, error } = await supabase.rpc('grant_project_editor', {
    p_project_id: projectId,
    p_email: email.trim(),
  })
  if (error) throw new Error(translateEditorError(error.message))
  return data as unknown as GrantEditorResult
}

export async function revokeProjectEditor(projectId: string, userId: string): Promise<boolean> {
  const { data, error } = await supabase.rpc('revoke_project_editor', {
    p_project_id: projectId,
    p_user_id: userId,
  })
  if (error) throw new Error(translateEditorError(error.message))
  return Boolean(data)
}

export async function listCompositionEditors(compositionId: string): Promise<EditorEntry[]> {
  const { data, error } = await supabase.rpc('list_composition_editors', { p_composition_id: compositionId })
  if (error) throw new Error(translateEditorError(error.message))
  return data ?? []
}

export async function grantCompositionEditor(compositionId: string, email: string): Promise<GrantEditorResult> {
  const { data, error } = await supabase.rpc('grant_composition_editor', {
    p_composition_id: compositionId,
    p_email: email.trim(),
  })
  if (error) throw new Error(translateEditorError(error.message))
  return data as unknown as GrantEditorResult
}

export async function revokeCompositionEditor(compositionId: string, userId: string): Promise<boolean> {
  const { data, error } = await supabase.rpc('revoke_composition_editor', {
    p_composition_id: compositionId,
    p_user_id: userId,
  })
  if (error) throw new Error(translateEditorError(error.message))
  return Boolean(data)
}
