import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { executionStatus } from '@/domain/taskStatus'
import { displayNames } from '@/domain/labels'
import { createAnnotation, deleteAnnotation, listAnnotations, updateAnnotation } from '@/services/annotations'
import type { AnnotationWithAuthor, TaskRow } from '@/types/domain'

/* ------------------------------------------------------------------ */
/* Ícones (versão sólida, como no desenho de referência)               */
/* ------------------------------------------------------------------ */

function CalendarIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
      <rect x="2" y="4.5" width="20" height="17" rx="3" />
      <rect x="5" y="1.5" width="2.6" height="5" rx="1.3" />
      <rect x="16.4" y="1.5" width="2.6" height="5" rx="1.3" />
      <g fill="#fff">
        <circle cx="8" cy="11" r="1.6" />
        <circle cx="16" cy="11" r="1.6" />
        <circle cx="8" cy="16.5" r="1.6" />
        <circle cx="16" cy="16.5" r="1.6" />
      </g>
    </svg>
  )
}

function UserIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
      <circle cx="12" cy="7.2" r="4.6" />
      <path d="M12 13.4c-5.2 0-9 2.7-9 6.2v1.1c0 .9.7 1.6 1.6 1.6h14.8c.9 0 1.6-.7 1.6-1.6v-1.1c0-3.5-3.8-6.2-9-6.2Z" />
    </svg>
  )
}

function BuildingIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
      <path d="M4 21V6.5a1.5 1.5 0 0 1 1.5-1.5h6A1.5 1.5 0 0 1 13 6.5V21h1.5V3.5A1.5 1.5 0 0 1 16 2h2.5A1.5 1.5 0 0 1 20 3.5V21h-2v-3h-4v3H4Zm3.5-6h3v-3h-3v3Zm0-5.5h3V6h-3v3.5ZM15 13h3v-3h-3v3Zm0-5.5h3V4.5h-3V7.5ZM4 21h16v1.5H4V21Z" />
    </svg>
  )
}

function ClipboardIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M9 4.5h6a1 1 0 0 1 1 1v1h1.6A1.6 1.6 0 0 1 19.2 8v12.4a1.6 1.6 0 0 1-1.6 1.6H6.4a1.6 1.6 0 0 1-1.6-1.6V8a1.6 1.6 0 0 1 1.6-1.6H8v-1a1 1 0 0 1 1-1Z" />
      <rect x="9" y="2.6" width="6" height="3.6" rx="1.1" />
      <path d="M8.6 11.2h6.8M8.6 14.6h6.8M8.6 18h4.2" strokeWidth="1.6" />
    </svg>
  )
}

function FileIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
      <path d="M5.5 2h7.3l5.7 5.7V20a2 2 0 0 1-2 2h-11a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2Z" />
      <g stroke="#fff" strokeWidth="1.6" strokeLinecap="round">
        <path d="M7.8 11h8.4M7.8 14.4h8.4M7.8 17.8h5.4" />
      </g>
    </svg>
  )
}

function ChatIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
      <path d="M3.6 4h16.8a2 2 0 0 1 2 2v9.4a2 2 0 0 1-2 2H9.4L4 21.6V17H3.6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z" />
      <g fill="#fff">
        <circle cx="8" cy="10.6" r="1.5" />
        <circle cx="12" cy="10.6" r="1.5" />
        <circle cx="16" cy="10.6" r="1.5" />
      </g>
    </svg>
  )
}

function PencilIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
      <path d="M3.6 16.7 15.7 4.6a2.5 2.5 0 0 1 3.5 3.5L7.1 20.2l-4.7 1.2 1.2-4.7Z" />
      <path d="m14.4 5.9 3.7 3.7" stroke="#fff" strokeWidth="1.2" />
    </svg>
  )
}

function SendIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
      <path d="M21.7 2.3 2.3 9.6a.7.7 0 0 0 .1 1.3l6.6 2.3 2.3 6.6a.7.7 0 0 0 1.3.1L21.7 2.3Z" />
    </svg>
  )
}

function ClockIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9" />
      <path d="M12 6.8v5.6l3.4 2.1" />
    </svg>
  )
}

function MoreIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
      <circle cx="5.2" cy="12" r="1.9" />
      <circle cx="12" cy="12" r="1.9" />
      <circle cx="18.8" cy="12" r="1.9" />
    </svg>
  )
}

/* ------------------------------------------------------------------ */
/* Formatação                                                          */
/* ------------------------------------------------------------------ */

function formatDate(value: string | null | undefined): string {
  if (!value) return '—'
  const [year, month, day] = value.split('-')
  if (!year || !month || !day) return '—'
  return day + '/' + month + '/' + year
}

function formatDateTime(value: string | null | undefined): string {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  const day = String(date.getDate()).padStart(2, '0')
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const hours = String(date.getHours()).padStart(2, '0')
  const minutes = String(date.getMinutes()).padStart(2, '0')
  return day + '/' + month + '/' + date.getFullYear() + ' às ' + hours + ':' + minutes
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}

const AVATAR_COLORS = ['#7c3aed', '#16a34a', '#2563eb', '#db2777', '#d97706', '#0891b2', '#dc2626', '#475569']

function avatarColor(name: string): string {
  let hash = 0
  for (let index = 0; index < name.length; index += 1) {
    hash = (hash * 31 + name.charCodeAt(index)) % 100000
  }
  return AVATAR_COLORS[hash % AVATAR_COLORS.length]
}

/* ------------------------------------------------------------------ */
/* Modal                                                               */
/* ------------------------------------------------------------------ */

export interface TaskDetailsModalProps {
  task: TaskRow
  /** Progresso efetivo da atividade (tarefa com subtarefas = resumo delas). */
  progress: number
  /**
   * Período efetivo da atividade (o mesmo mostrado no quadro). Quando a
   * atividade tem subtarefas, o resumo abraça o período delas.
   */
  range?: { start: string | null; end: string | null } | null
  /** Anotações já carregadas quando o modal foi aberto. */
  /** Id do usuário logado (autor das novas anotações). */
  userId: string
  /** Se o usuário pode registrar anotações nesta atividade. */
  canAnnotate: boolean
  onClose: () => void
}

export function TaskDetailsModal({
  task,
  progress,
  range,
  userId,
  canAnnotate,
  onClose,
}: TaskDetailsModalProps) {
  const [annotations, setAnnotations] = useState<AnnotationWithAuthor[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const [saving, setSaving] = useState(false)
  const [menuId, setMenuId] = useState<string | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editingText, setEditingText] = useState('')
  const inputRef = useRef<HTMLInputElement | null>(null)
  const notesRef = useRef<HTMLDivElement | null>(null)

  /** Recarrega as anotações (soft refresh após salvar ou excluir). */
  const refresh = useCallback(async () => {
    setLoading(true)
    try {
      const list = await listAnnotations(task.id)
      setAnnotations(list)
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível carregar as anotações.')
    } finally {
      setLoading(false)
    }
  }, [task.id])

  // Carrega as anotações ao abrir o modal (e ao trocar de atividade).
  useEffect(() => {
    let cancelled = false
    void listAnnotations(task.id)
      .then((list) => {
        if (cancelled) return
        setAnnotations(list)
        setError(null)
        setLoading(false)
      })
      .catch((err: unknown) => {
        if (cancelled) return
        setError(err instanceof Error ? err.message : 'Não foi possível carregar as anotações.')
        setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [task.id])

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  const status = useMemo(() => executionStatus(progress), [progress])

  async function handleSave() {
    const body = draft.trim()
    if (!body || saving) return
    setSaving(true)
    try {
      await createAnnotation({ taskId: task.id, authorId: userId, body })
      setDraft('')
      await refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível salvar a anotação.')
    } finally {
      setSaving(false)
    }
  }

  async function handleUpdate(id: string) {
    const body = editingText.trim()
    if (!body) return
    try {
      await updateAnnotation(id, body)
      setEditingId(null)
      setEditingText('')
      await refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível editar a anotação.')
    }
  }

  async function handleDelete(id: string) {
    setMenuId(null)
    try {
      await deleteAnnotation(id)
      await refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível excluir a anotação.')
    }
  }

  const lastUpdate = annotations[0]?.updated_at ?? task.updated_at

  return (
    <div className="tdm-overlay" role="dialog" aria-modal="true" aria-label={'Detalhes de ' + task.name}>
      <div className="tdm-modal">
        {/* Encadernação lateral (argolas metálicas do kit visual) */}
        <div className="tdm-spine" aria-hidden="true" />

        <div className="tdm-body">
          <header className="tdm-head">
            <span className="tdm-head-icon">
              <ClipboardIcon className="tdm-svg-clipboard" />
            </span>
            <h2 className="tdm-title">{task.name}</h2>
            <button type="button" className="tdm-close" onClick={onClose} aria-label="Fechar">
              <X aria-hidden="true" />
            </button>
          </header>

          <div className="tdm-rule" />

          <div className="tdm-facts">
            <div className="tdm-fact">
              <CalendarIcon className="tdm-svg-calendar" />
              <div>
                <span className="tdm-fact-label">Início</span>
                <strong className="tdm-fact-value">{formatDate(range?.start ?? task.start_date)}</strong>
              </div>
            </div>
            <span className="tdm-fact-sep" aria-hidden="true" />
            <div className="tdm-fact">
              <CalendarIcon className="tdm-svg-calendar" />
              <div>
                <span className="tdm-fact-label">Fim</span>
                <strong className="tdm-fact-value">{formatDate(range?.end ?? task.end_date)}</strong>
              </div>
            </div>
            <span className="tdm-fact-sep" aria-hidden="true" />
            <div className="tdm-fact">
              <BuildingIcon className="tdm-svg-building" />
              <div>
                <span className="tdm-fact-label">Setor</span>
                <strong className="tdm-fact-value">{displayNames(task.sector_name) || '—'}</strong>
              </div>
            </div>
            <span className="tdm-fact-sep" aria-hidden="true" />
            <div className="tdm-fact">
              <UserIcon className="tdm-svg-user" />
              <div>
                <span className="tdm-fact-label">Responsável</span>
                <strong className="tdm-fact-value">{displayNames(task.responsible_name) || '—'}</strong>
              </div>
            </div>
            <span className={'tdm-status ' + status.className}>
              <span className="tdm-status-dot" aria-hidden="true" />
              {status.label}
            </span>
          </div>

          <div className="tdm-rule" />

          <section className="tdm-description">
            <h3 className="tdm-section-title">
              <FileIcon className="tdm-svg-file" />
              Descrição da atividade
            </h3>
            <p className="tdm-description-text">
              {task.description?.trim() ? task.description : 'Esta atividade não tem descrição.'}
            </p>
          </section>

          <div className="tdm-rule" />

          <section className="tdm-notes" ref={notesRef}>
            <div className="tdm-notes-head">
              <h3 className="tdm-section-title">
                <ChatIcon className="tdm-svg-chat" />
                Anotações
              </h3>
            </div>

            {error ? <p className="tdm-error">{error}</p> : null}

            {loading ? (
              <p className="tdm-empty">Carregando anotações...</p>
            ) : annotations.length === 0 ? (
              <p className="tdm-empty">Nenhuma anotação registrada nesta atividade.</p>
            ) : (
              <div className="tdm-timeline">
                {annotations.map((annotation) => {
                  const authorName = annotation.author?.display_name?.trim() || 'Usuário'
                  const isAuthor = annotation.author_id === userId
                  const isEditing = editingId === annotation.id
                  return (
                    <div key={annotation.id} className="tdm-note">
                      <span className="tdm-note-dot" aria-hidden="true" />
                      <div className="tdm-note-card">
                        <div className="tdm-note-head">
                          <span
                            className="tdm-avatar"
                            style={{ backgroundColor: avatarColor(authorName) }}
                            aria-hidden="true"
                          >
                            {initials(authorName)}
                          </span>
                          <div className="tdm-note-meta">
                            <strong>{authorName}</strong>
                            <span className="tdm-note-bar" aria-hidden="true">
                              |
                            </span>
                            <span className="tdm-note-date">{formatDateTime(annotation.created_at)}</span>
                          </div>
                          {isAuthor ? (
                            <div className="tdm-menu-wrap">
                              <button
                                type="button"
                                className="tdm-note-menu"
                                aria-label="Opções da anotação"
                                aria-expanded={menuId === annotation.id}
                                onClick={() =>
                                  setMenuId((current) => (current === annotation.id ? null : annotation.id))
                                }
                              >
                                <MoreIcon className="tdm-svg-more" />
                              </button>
                              {menuId === annotation.id ? (
                                <div className="tdm-menu" role="menu">
                                  <button
                                    type="button"
                                    role="menuitem"
                                    onClick={() => {
                                      setMenuId(null)
                                      setEditingId(annotation.id)
                                      setEditingText(annotation.body)
                                    }}
                                  >
                                    Editar anotação
                                  </button>
                                  <button
                                    type="button"
                                    role="menuitem"
                                    className="tdm-menu-danger"
                                    onClick={() => void handleDelete(annotation.id)}
                                  >
                                    Excluir anotação
                                  </button>
                                </div>
                              ) : null}
                            </div>
                          ) : null}
                        </div>
                        {isEditing ? (
                          <div className="tdm-note-edit">
                            <textarea
                              value={editingText}
                              onChange={(event) => setEditingText(event.target.value)}
                              rows={3}
                              className="tdm-note-textarea"
                              aria-label="Texto da anotação"
                            />
                            <div className="tdm-note-edit-actions">
                              <button
                                type="button"
                                className="tdm-btn-ghost"
                                onClick={() => {
                                  setEditingId(null)
                                  setEditingText('')
                                }}
                              >
                                Cancelar
                              </button>
                              <button
                                type="button"
                                className="tdm-btn-primary"
                                onClick={() => void handleUpdate(annotation.id)}
                              >
                                Salvar
                              </button>
                            </div>
                          </div>
                        ) : (
                          <p className="tdm-note-text">{annotation.body}</p>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}

            <div className="tdm-composer">
              <div className="tdm-input">
                <PencilIcon className="tdm-svg-pencil" />
                <input
                  ref={inputRef}
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') void handleSave()
                  }}
                  placeholder="Registre uma nova anotação..."
                  aria-label="Nova anotação"
                  disabled={!canAnnotate}
                />
              </div>
              <button
                type="button"
                className="tdm-btn-primary tdm-save"
                onClick={() => void handleSave()}
                disabled={!canAnnotate || !draft.trim() || saving}
              >
                <SendIcon className="tdm-svg-send" />
                Salvar anotação
              </button>
            </div>

            <div className="tdm-rule" />

            <footer className="tdm-footer">
              <ClockIcon className="tdm-svg-clock" />
              Última atualização: {formatDateTime(lastUpdate)}
            </footer>
          </section>

          <img
            className="tdm-quill"
            src={import.meta.env.BASE_URL + 'assets/notebook/caneta-tinteiro.svg'}
            alt=""
            aria-hidden="true"
          />
        </div>
      </div>
    </div>
  )
}
