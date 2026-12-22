import { supabase } from '@/lib/supabase'
import type { Profile } from '@/types/domain'

const PROFILE_COLUMNS = 'id, display_name, email, created_at'

export async function fetchProfile(userId: string): Promise<Profile | null> {
  const { data, error } = await supabase
    .from('profiles')
    .select(PROFILE_COLUMNS)
    .eq('id', userId)
    .maybeSingle()

  if (error) throw error
  return data
}

export async function updateProfileDisplayName(userId: string, displayName: string): Promise<Profile> {
  const trimmed = displayName.trim()
  if (!trimmed) {
    throw new Error('O nome de exibição não pode ficar vazio.')
  }

  const { data, error } = await supabase
    .from('profiles')
    .update({ display_name: trimmed })
    .eq('id', userId)
    .select(PROFILE_COLUMNS)
    .single()

  if (error) throw error
  return data
}
