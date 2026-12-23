import { supabase } from '@/lib/supabase'
import type { AnnotationWithAuthor } from '@/types/domain'

const ANNOTATION_COLUMNS =
  'id, task_id, author_id, body, created_at, updated_at, author:profiles!annotations_author_id_fkey(id, display_name)'

function normalizeAuthor(row: Record<string, unknown>): AnnotationWithAuthor {
  const author = row.author
  const record = (Array.isArray(author) ? author[0] : author) as AnnotationWithAuthor['author']
  return { ...(row as unknown as AnnotationWithAuthor), author: record ?? null }
}

/** Anotações de uma atividade, da mais recente para a mais antiga. */
export async function listAnnotations(taskId: string): Promise<AnnotationWithAuthor[]> {
  const { data, error } = await supabase
    .from('annotations')
    .select(ANNOTATION_COLUMNS)
    .eq('task_id', taskId)
    .order('created_at', { ascending: false })

  if (error) throw error
  return (data ?? []).map((row) => normalizeAuthor(row as unknown as Record<string, unknown>))
}

export async function createAnnotation(input: {
  taskId: string
  authorId: string
  body: string
}): Promise<AnnotationWithAuthor> {
  const { data, error } = await supabase
    .from('annotations')
    .insert({
      task_id: input.taskId,
      author_id: input.authorId,
      body: input.body.trim(),
    })
    .select(ANNOTATION_COLUMNS)
    .single()

  if (error) throw error
  return normalizeAuthor(data as unknown as Record<string, unknown>)
}

/** Edita o texto da anotação (somente o autor pode, garantido pela RLS). */
export async function updateAnnotation(id: string, body: string): Promise<void> {
  const { error } = await supabase
    .from('annotations')
    .update({ body: body.trim() })
    .eq('id', id)

  if (error) throw error
}

/** Exclui a anotação (somente o autor pode, garantido pela RLS). */
export async function deleteAnnotation(id: string): Promise<void> {
  const { error } = await supabase.from('annotations').delete().eq('id', id)
  if (error) throw error
}
