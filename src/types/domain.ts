import type { Database } from './database.types'

/** Tipos de domínio da aplicação. */

type GanttTables = Database['gantt']['Tables']

export type ProjectRow = GanttTables['projects']['Row']
export type TaskRow = GanttTables['tasks']['Row']
export type DependencyRow = GanttTables['dependencies']['Row']

export interface Profile {
  id: string
  display_name: string
  email: string | null
  created_at: string
}

export type ProjectRole = 'owner' | 'editor' | 'viewer'

export interface ProjectWithOwner extends ProjectRow {
  owner: Pick<Profile, 'id' | 'display_name' | 'email'> | null
}

export interface EditorEntry {
  editor_user_id: string
  display_name: string
  authorized_email: string
  created_at: string
}

export interface GrantEditorResult {
  id: string
  user_id: string
  display_name: string
  authorized_email: string
  created_at: string
}

export type DependencyType = 'FS' | 'SS' | 'FF' | 'SF'

export type AnnotationRow = GanttTables['annotations']['Row']

export interface AnnotationWithAuthor extends AnnotationRow {
  /** Autor da anotação (usuário logado no momento da criação). */
  author: Pick<Profile, 'id' | 'display_name'> | null
}

export type CompositionRow = GanttTables['compositions']['Row']
export type CompositionProjectRow = GanttTables['composition_projects']['Row']

export interface CompositionProjectLink extends CompositionProjectRow {
  project: { id: string; name: string; owner_id: string } | null
}

export interface CompositionWithOwner extends CompositionRow {
  owner: Pick<Profile, 'id' | 'display_name' | 'email'> | null
  composition_projects: CompositionProjectLink[]
}
