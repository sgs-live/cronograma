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
import type { TaskRow } from '@/types/domain'

interface DeleteTasksDialogProps {
  open: boolean
  taskIds: string[]
  tasks: TaskRow[]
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
  mode,
  onModeChange,
  onConfirm,
  onClose,
}: DeleteTasksDialogProps) {
  const preview = planTaskDeletion(tasks, taskIds, mode)
  const descendantCount = preview.descendantsCount
  const atRoot = taskIds.every((id) => (tasks.find((task) => task.id === id)?.parent_id ?? null) === null)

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
