/** Tipos de domínio da aplicação (independentes do formato do banco). */

export interface Profile {
  id: string
  display_name: string
  email: string | null
  created_at: string
}

export type ProjectRole = 'owner' | 'editor' | 'viewer'

export interface EditorEntry {
  editor_user_id: string
  display_name: string
  authorized_email: string
  created_at: string
}
