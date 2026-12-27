import { useMemo } from 'react'
import { Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { planTaskDeletion, type TaskDeletionMode } from '@/domain/tasks'
import type { DependencyRow, TaskRow } from '@/types/domain'

interface DeleteTasksDialogProps {
  open: boolean
  taskIds: string[]
  tasks: TaskRow[]
  /** Dependências do cronograma (para informar as atividades afetadas). */
  dependencies: DependencyRow[]
  mode: TaskDeletionMode
  onModeChange: (mode: TaskDeletionMode) => void
  onConfirm: () => void
  onClose: () => void
}

/**
 * Confirmação de exclusão de atividades.
 * Quando a atividade tem subtarefas aninhadas, o usuário escolhe se elas
 * também serão excluídas ou se sobem de nível e continuam existindo.
 */
export function DeleteTasksDialog({
  open,
  taskIds,
  tasks,
  dependencies,
  mode,
  onModeChange,
  onConfirm,
  onClose,
}: DeleteTasksDialogProps) {
  const preview = planTaskDeletion(tasks, taskIds, mode)
  const descendantCount = preview.descendantsCount
  const atRoot = taskIds.every((id) => (tasks.find((task) => task.id === id)?.parent_id ?? null) === null)

  // Vínculos que somem com a exclusão e atividades que ficam sem dependência.
  const affected = useMemo(() => {
    const removed = new Set(preview.removedIds)
    const names = new Map<string, string>()
    let count = 0
    for (const dep of dependencies) {
      const removesPredecessor = removed.has(dep.predecessor_id)
      const removesSuccessor = removed.has(dep.successor_id)
      if (!removesPredecessor && !removesSuccessor) continue
      count += 1
      const otherId = removesPredecessor ? dep.successor_id : dep.predecessor_id
      if (removesPredecessor && removesSuccessor) continue
      const other = tasks.find((task) => task.id === otherId)
      if (other) names.set(other.id, other.name)
    }
    return { count, names: [...names.values()] }
  }, [dependencies, preview.removedIds, tasks])

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{taskIds.length > 1 ? 'Excluir ' + taskIds.length + ' atividades?' : 'Excluir atividade?'}</DialogTitle>
          <DialogDescription>
            {descendantCount > 0
              ? 'Esta atividade tem ' +
                descendantCount +
                (descendantCount === 1 ? ' subtarefa aninhada.' : ' subtarefas aninhadas.') +
                ' Escolha o que fazer com elas.'
              : 'As dependências relacionadas também serão excluídas. Esta ação não pode ser desfeita.'}
          </DialogDescription>
        </DialogHeader>

        {affected.count > 0 ? (
          <div className="rounded-lg border border-border bg-muted/40 p-3 text-sm">
            <p className="font-medium text-foreground">
              {affected.count === 1
                ? '1 vínculo de dependência será removido'
                : affected.count + ' vínculos de dependência serão removidos'}
            </p>
            {affected.names.length > 0 ? (
              <p className="mt-1 text-muted-foreground">
                Atividades afetadas: {affected.names.join(', ')}.
              </p>
            ) : null}
          </div>
        ) : null}

        {descendantCount > 0 ? (
          <div className="flex flex-col gap-2">
            <label
              className={
                'flex cursor-pointer items-start gap-3 rounded-lg border p-3 text-left transition-colors ' +
                (mode === 'promote' ? 'border-primary bg-primary/5' : 'border-border hover:bg-muted/50')
              }
            >
              <input
                type="radio"
                name="exclusao-subtarefas"
                className="mt-0.5 size-4 shrink-0 accent-primary"
                checked={mode === 'promote'}
                onChange={() => onModeChange('promote')}
              />
              <span className="min-w-0">
                <span className="block text-sm font-medium">Manter as subtarefas</span>
                <span className="block text-xs leading-relaxed text-muted-foreground">
                  As {descendantCount} subtarefas {atRoot ? 'sobem para o nível de tarefas' : 'sobem um nível'} e
                  continuam existindo como atividades independentes, com as dependências preservadas.
                </span>
              </span>
            </label>
            <label
              className={
                'flex cursor-pointer items-start gap-3 rounded-lg border p-3 text-left transition-colors ' +
                (mode === 'cascade' ? 'border-primary bg-primary/5' : 'border-border hover:bg-muted/50')
              }
            >
              <input
                type="radio"
                name="exclusao-subtarefas"
                className="mt-0.5 size-4 shrink-0 accent-primary"
                checked={mode === 'cascade'}
                onChange={() => onModeChange('cascade')}
              />
              <span className="min-w-0">
                <span className="block text-sm font-medium">Excluir também as subtarefas</span>
                <span className="block text-xs leading-relaxed text-muted-foreground">
                  A atividade e suas {descendantCount} subtarefas serão apagadas. Esta ação não pode ser desfeita.
                </span>
              </span>
            </label>
          </div>
        ) : null}

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="button" variant="destructive" onClick={onConfirm}>
            <Trash2 aria-hidden="true" />
            {descendantCount > 0 && mode === 'cascade' ? 'Excluir tudo' : 'Excluir'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
