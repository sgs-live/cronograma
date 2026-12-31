import { useCallback, useEffect, useRef, useState } from 'react'
import { sortTasksParentsFirst } from '@/domain/tasks'
import { normalizeNames } from '@/domain/labels'
import { deleteDependencies, upsertDependencies, type DependencyWrite } from '@/services/dependencies'
import { deleteTasks, upsertTasks, type TaskWrite } from '@/services/tasks'
import type { DependencyRow, TaskRow } from '@/types/domain'

export type SaveStatus = 'saved' | 'pending' | 'saving' | 'error'

const DEBOUNCE_MS = 800

interface PendingState {
  taskUpserts: Map<string, TaskRow>
  taskDeletes: Set<string>
  dependencyUpserts: Map<string, DependencyRow>
  dependencyDeletes: Set<string>
}

function createEmptyPending(): PendingState {
  return {
    taskUpserts: new Map(),
    taskDeletes: new Set(),
    dependencyUpserts: new Map(),
    dependencyDeletes: new Set(),
  }
}

function isPendingEmpty(pending: PendingState): boolean {
  return (
    pending.taskUpserts.size === 0 &&
    pending.taskDeletes.size === 0 &&
    pending.dependencyUpserts.size === 0 &&
    pending.dependencyDeletes.size === 0
  )
}

function toTaskWrite(task: TaskRow): TaskWrite {
  return {
    id: task.id,
    project_id: task.project_id,
    parent_id: task.parent_id,
    name: task.name,
    description: task.description,
    start_date: task.start_date,
    end_date: task.end_date,
    progress: task.progress,
    color: task.color,
    position: task.position,
    is_milestone: task.is_milestone,
    // Vazio quebra a restrição do banco (`tasks_responsible_name_check`).
    responsible_name: normalizeNames(task.responsible_name),
    // O mesmo vale para o setor (`tasks_sector_name_check`).
    sector_name: normalizeNames(task.sector_name),
  }
}

function toDependencyWrite(dep: DependencyRow): DependencyWrite {
  return {
    id: dep.id,
    project_id: dep.project_id,
    predecessor_id: dep.predecessor_id,
    successor_id: dep.successor_id,
    type: dep.type,
    lag: dep.lag,
  }
}

/**
 * Verdadeiro quando o servidor recusou a operacao por falta de permissao.
 *
 * A RLS do banco responde com "row-level security" quando o usuario nao e mais
 * editor do cronograma — acontece quando o proprietario revoga a autorizacao
 * com o cronograma aberto no editor.
 */
export function isPermissionError(err: unknown): boolean {
  const message =
    typeof err === 'object' && err !== null && 'message' in err && typeof (err as { message: unknown }).message === 'string'
      ? (err as { message: string }).message
      : ''
  return message.toLowerCase().includes('row-level security')
}

export function describeSaveError(err: unknown): string {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return 'Sem conexão com a internet. As alterações serão reenviadas quando a conexão voltar.'
  }
  const message =
    typeof err === 'object' && err !== null && 'message' in err && typeof (err as { message: unknown }).message === 'string'
      ? (err as { message: string }).message
      : ''
  if (message.includes('dependency_cycle')) return 'Dependência recusada pelo servidor: criaria um ciclo.'
  if (message.toLowerCase().includes('row-level security')) {
    return 'Você não tem permissão para alterar este cronograma.'
  }
  if (message.toLowerCase().includes('tasks_responsible_name_check')) {
    return 'O responsável da atividade não pode ficar em branco: preencha o campo "Responsável" ou apague o texto dele.'
  }
  if (message.toLowerCase().includes('violates check constraint')) {
    return 'Dados inválidos: verifique datas, nome, responsável e progresso da atividade.'
  }
  if (message.toLowerCase().includes('foreign key')) {
    return 'Não foi possível ligar as atividades: uma delas ainda não está salva no banco. Salve as atividades e tente de novo.'
  }
  if (message.toLowerCase().includes('failed to fetch') || message.toLowerCase().includes('network')) {
    return 'Falha de conexão. As alterações pendentes serão reenviadas.'
  }
  return 'Não foi possível salvar as alterações. Tente novamente.'
}

export interface ScheduleAutosave {
  status: SaveStatus
  error: string | null
  /** Verdadeiro quando o ultimo erro foi recusa de permissao do banco. */
  permissionDenied: boolean
  /** Registra o que fazer quando o banco recusa a gravacao por permissao. */
  onPermissionDenied: (handler: (() => void) | null) => void
  markTaskUpsert: (task: TaskRow) => void
  markTasksUpsert: (tasks: TaskRow[]) => void
  markTaskDelete: (ids: string[]) => void
  markDependencyUpsert: (dep: DependencyRow) => void
  markDependencyDelete: (id: string) => void
  flushNow: () => Promise<void>
  retry: () => void
  /** Descarta o que esta pendente (usado quando a permissao foi revogada). */
  discard: () => void
}

/**
 * Fila de alterações com debounce para salvamento automático.
 * - Agrupa alterações contínuas (arrastar/redimensionar) em um único salvamento.
 * - Em caso de erro mantém as alterações pendentes e permite tentar novamente.
 * - Reenvia automaticamente quando a conexão volta.
 */
export function useScheduleAutosave(): ScheduleAutosave {
  const pendingRef = useRef<PendingState>(createEmptyPending())
  const timerRef = useRef<number | null>(null)
  const savingRef = useRef(false)
  const flushRef = useRef<() => Promise<void>>(async () => {})
  const [status, setStatus] = useState<SaveStatus>('saved')
  const [error, setError] = useState<string | null>(null)
  const [permissionDenied, setPermissionDenied] = useState(false)
  // Quem reage a perda de permissao (a tela do cronograma).
  const permissionHandlerRef = useRef<(() => void) | null>(null)

  const scheduleFlush = useCallback((delay: number = DEBOUNCE_MS) => {
    setStatus('pending')
    setError(null)
    if (timerRef.current !== null) window.clearTimeout(timerRef.current)
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null
      void flushRef.current()
    }, delay)
  }, [])

  const flush = useCallback(async (): Promise<void> => {
    if (savingRef.current) return
    if (isPendingEmpty(pendingRef.current)) {
      setStatus('saved')
      return
    }
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }

    savingRef.current = true
    setStatus('saving')
    setError(null)

    const snapshot: PendingState = {
      taskUpserts: new Map(pendingRef.current.taskUpserts),
      taskDeletes: new Set(pendingRef.current.taskDeletes),
      dependencyUpserts: new Map(pendingRef.current.dependencyUpserts),
      dependencyDeletes: new Set(pendingRef.current.dependencyDeletes),
    }
    pendingRef.current = createEmptyPending()

    const taskDeleteIds = [...snapshot.taskDeletes]
    const deletedTaskSet = new Set(taskDeleteIds)

    // Grava as alterações antes de excluir: quando uma atividade é excluída e as
    // subtarefas sobem de nível (parent_id = null), o ON DELETE CASCADE do banco
    // não pode mais alcançá-las.
    const tasksToUpsert = [...snapshot.taskUpserts.values()].filter((task) => !deletedTaskSet.has(task.id))
    const dependenciesToUpsert = [...snapshot.dependencyUpserts.values()].filter(
      (dep) => !deletedTaskSet.has(dep.predecessor_id) && !deletedTaskSet.has(dep.successor_id),
    )

    let firstError: unknown = null

    // Fase 1 — atividades.
    try {
      await upsertTasks(sortTasksParentsFirst(tasksToUpsert).map(toTaskWrite))
      await deleteTasks(taskDeleteIds)
      const pending = pendingRef.current
      taskDeleteIds.forEach((id) => pending.taskDeletes.delete(id))
      tasksToUpsert.forEach((task) => {
        // Só remove da fila se não houver uma alteração mais recente da mesma atividade.
        if (pending.taskUpserts.get(task.id) === task) pending.taskUpserts.delete(task.id)
      })
    } catch (err) {
      firstError = err
      // Devolve o snapshot para a fila (operações idempotentes), sem sobrescrever alterações mais recentes.
      const pending = pendingRef.current
      taskDeleteIds.forEach((id) => {
        pending.taskUpserts.delete(id)
        pending.taskDeletes.add(id)
      })
      tasksToUpsert.forEach((task) => {
        if (!pending.taskDeletes.has(task.id) && !pending.taskUpserts.has(task.id)) pending.taskUpserts.set(task.id, task)
      })
    }

    // Fase 2 — dependências. Roda mesmo que a fase 1 tenha falhado: uma
    // atividade inválida não pode impedir a gravação dos elos de dependência.
    try {
      await deleteDependencies([...snapshot.dependencyDeletes])
      await upsertDependencies(dependenciesToUpsert.map(toDependencyWrite))
      const pending = pendingRef.current
      snapshot.dependencyDeletes.forEach((id) => pending.dependencyDeletes.delete(id))
      dependenciesToUpsert.forEach((dep) => {
        if (pending.dependencyUpserts.get(dep.id) === dep) pending.dependencyUpserts.delete(dep.id)
      })
    } catch (err) {
      if (!firstError) firstError = err
      const pending = pendingRef.current
      snapshot.dependencyDeletes.forEach((id) => {
        pending.dependencyUpserts.delete(id)
        pending.dependencyDeletes.add(id)
      })
      dependenciesToUpsert.forEach((dep) => {
        if (!pending.dependencyDeletes.has(dep.id) && !pending.dependencyUpserts.has(dep.id)) pending.dependencyUpserts.set(dep.id, dep)
      })
    }

    savingRef.current = false
    if (firstError) {
      setStatus('error')
      setError(describeSaveError(firstError))
      const denied = isPermissionError(firstError)
      setPermissionDenied(denied)
      if (denied) permissionHandlerRef.current?.()
    } else if (!isPendingEmpty(pendingRef.current)) {
      scheduleFlush(250)
    } else {
      setStatus('saved')
      setPermissionDenied(false)
    }
  }, [scheduleFlush])

  useEffect(() => {
    flushRef.current = flush
  }, [flush])

  // Aviso ao fechar/recarregar a página com alterações não salvas.
  useEffect(() => {
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!isPendingEmpty(pendingRef.current) || savingRef.current) {
        event.preventDefault()
        event.returnValue = ''
      }
    }
    window.addEventListener('beforeunload', handleBeforeUnload)
    return () => window.removeEventListener('beforeunload', handleBeforeUnload)
  }, [])

  // Reenvio automático quando a conexão é restabelecida.
  useEffect(() => {
    const handleOnline = () => {
      if (!isPendingEmpty(pendingRef.current)) {
        void flushRef.current()
      }
    }
    window.addEventListener('online', handleOnline)
    return () => window.removeEventListener('online', handleOnline)
  }, [])

  // Ao desmontar (troca de rota), tenta concluir o que estiver pendente.
  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current)
      if (!isPendingEmpty(pendingRef.current)) void flushRef.current()
    }
  }, [])

  const markTaskUpsert = useCallback(
    (task: TaskRow) => {
      const pending = pendingRef.current
      pending.taskDeletes.delete(task.id)
      pending.taskUpserts.set(task.id, task)
      scheduleFlush()
    },
    [scheduleFlush],
  )

  const markTasksUpsert = useCallback(
    (tasks: TaskRow[]) => {
      if (tasks.length === 0) return
      const pending = pendingRef.current
      for (const task of tasks) {
        pending.taskDeletes.delete(task.id)
        pending.taskUpserts.set(task.id, task)
      }
      scheduleFlush()
    },
    [scheduleFlush],
  )

  const markTaskDelete = useCallback(
    (ids: string[]) => {
      if (ids.length === 0) return
      const pending = pendingRef.current
      for (const id of ids) {
        pending.taskUpserts.delete(id)
        pending.taskDeletes.add(id)
      }
      pending.dependencyUpserts.forEach((dep, depId) => {
        if (ids.includes(dep.predecessor_id) || ids.includes(dep.successor_id)) {
          pending.dependencyUpserts.delete(depId)
        }
      })
      scheduleFlush()
    },
    [scheduleFlush],
  )

  const markDependencyUpsert = useCallback(
    (dep: DependencyRow) => {
      const pending = pendingRef.current
      pending.dependencyDeletes.delete(dep.id)
      pending.dependencyUpserts.set(dep.id, dep)
      scheduleFlush()
    },
    [scheduleFlush],
  )

  const markDependencyDelete = useCallback(
    (id: string) => {
      const pending = pendingRef.current
      pending.dependencyUpserts.delete(id)
      pending.dependencyDeletes.add(id)
      scheduleFlush()
    },
    [scheduleFlush],
  )

  const flushNow = useCallback(() => flushRef.current(), [])
  const retry = useCallback(() => {
    setError(null)
    void flushRef.current()
  }, [])

  /**
   * Esquece o que ficou pendente: usado quando o proprietario revoga a
   * autorizacao e o que nao chegou a ser gravado deve sumir da tela.
   */
  const onPermissionDenied = useCallback((handler: (() => void) | null) => {
    permissionHandlerRef.current = handler
  }, [])

  const discard = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
    pendingRef.current = createEmptyPending()
    setStatus('saved')
    setError(null)
    setPermissionDenied(false)
  }, [])

  return {
    status,
    error,
    permissionDenied,
    markTaskUpsert,
    markTasksUpsert,
    markTaskDelete,
    markDependencyUpsert,
    markDependencyDelete,
    flushNow,
    retry,
    discard,
    onPermissionDenied,
  }
}
