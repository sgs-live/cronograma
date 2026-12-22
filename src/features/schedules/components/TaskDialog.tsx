import { useMemo, useState, type FormEvent } from 'react'
import { CircleAlert, Milestone } from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { listParentCandidates, type GroupOption } from '@/domain/tasks'
import type { TaskRow } from '@/types/domain'
import { isValidISODate } from '@/lib/dates'

export interface TaskDraft {
  name: string
  description: string
  start_date: string
  end_date: string
  progress: number
  color: string | null
  is_milestone: boolean
  /** Atividade que agrupa esta atividade (null = nível raiz). */
  parent_id: string | null
  /** Grupo da atividade, exibido na coluna "Grupo" da grade. */
  group_name: string | null
}

const TASK_COLOR_PALETTE = [
  '#2563eb',
  '#16a34a',
  '#d97706',
  '#dc2626',
  '#7c3aed',
  '#0891b2',
  '#db2777',
  '#475569',
]

interface TaskDialogProps {
  mode: 'create' | 'edit' | 'view'
  initial: TaskDraft
  parentName?: string | null
  taskHasChildren?: boolean
  /** Lista completa de atividades, usada para escolher a atividade pai. */
  tasks?: TaskRow[]
  /** Id da atividade sendo editada (usado para excluir a própria descendência da lista de pais). */
  taskId?: string | null
  /** Grupos já usados no cronograma, para sugerir e reaproveitar cores. */
  groups?: GroupOption[]
  onSubmit?: (draft: TaskDraft) => void
  onClose: () => void
}

export function TaskDialog({
  mode,
  initial,
  parentName,
  taskHasChildren = false,
  tasks = [],
  taskId = null,
  groups = [],
  onSubmit,
  onClose,
}: TaskDialogProps) {
  const readOnly = mode === 'view'
  const [name, setName] = useState(initial.name)
  const [description, setDescription] = useState(initial.description)
  const [startDate, setStartDate] = useState(initial.start_date)
  const [endDate, setEndDate] = useState(initial.end_date)
  const [progress, setProgress] = useState(String(initial.progress))
  const [color, setColor] = useState<string | null>(initial.color)
  const [isMilestone, setIsMilestone] = useState(initial.is_milestone)
  const [parentId, setParentId] = useState<string | null>(initial.parent_id ?? null)
  const [groupName, setGroupName] = useState(initial.group_name ?? '')
  const [error, setError] = useState<string | null>(null)

  // Candidatos a pai: exclui a própria atividade e sua descendência.
  const parentOptions = useMemo(
    () => listParentCandidates(tasks, mode === 'edit' ? taskId : null),
    [tasks, mode, taskId],
  )

  const isSummary = mode === 'edit' && taskHasChildren
  const datesDisabled = readOnly || isSummary
  const milestoneDisabled = readOnly || isSummary

  const title =
    mode === 'create' ? (parentName ? 'Nova subtarefa' : 'Nova atividade') : mode === 'edit' ? 'Editar atividade' : 'Detalhes da atividade'

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (readOnly || !onSubmit) return
    setError(null)

    const trimmedName = name.trim()
    if (!trimmedName) {
      setError('Informe o nome da atividade.')
      return
    }
    if (trimmedName.length > 300) {
      setError('O nome da atividade deve ter no máximo 300 caracteres.')
      return
    }

    const finalStart = startDate
    let finalEnd = endDate
    let finalProgress = progress.trim() === '' ? 0 : Number(progress)

    if (!isSummary) {
      if (!isValidISODate(finalStart)) {
        setError('Informe uma data de início válida.')
        return
      }
      if (isMilestone) {
        finalEnd = finalStart
        finalProgress = 0
      } else {
        if (!isValidISODate(finalEnd)) {
          setError('Informe uma data de término válida.')
          return
        }
        if (finalEnd < finalStart) {
          setError('A data de término não pode ser anterior à data de início.')
          return
        }
        if (!Number.isFinite(finalProgress) || !Number.isInteger(finalProgress) || finalProgress < 0 || finalProgress > 100) {
          setError('O progresso deve ser um número inteiro entre 0 e 100.')
          return
        }
      }
    }

    onSubmit({
      name: trimmedName,
      description: description.trim(),
      start_date: finalStart,
      end_date: finalEnd,
      progress: isSummary ? Math.min(100, Math.max(0, Math.round(Number(progress) || 0))) : finalProgress,
      color,
      is_milestone: isSummary ? false : isMilestone,
      parent_id: parentId,
      group_name: groupName.trim() ? groupName.trim() : null,
    })
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {mode === 'view'
              ? 'Informações da atividade selecionada.'
              : parentName
                ? 'Subtarefa de: ' + parentName
                : 'Defina os dados da atividade e salve.'}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          {error ? (
            <Alert variant="destructive">
              <CircleAlert aria-hidden="true" />
              <AlertTitle>Verifique os dados</AlertTitle>
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}

          <div className="space-y-1.5">
            <Label htmlFor="task-name">Nome</Label>
            <Input
              id="task-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Ex.: Levantamento de requisitos"
              disabled={readOnly}
              maxLength={300}
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="task-group">Grupo</Label>
            <input
              id="task-group"
              list="task-group-options"
              className="h-8 w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 py-1 text-base transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:cursor-not-allowed disabled:bg-input/50 disabled:opacity-50 md:text-sm dark:bg-input/30"
              value={groupName}
              disabled={readOnly}
              placeholder="Ex.: Bot de Restrição"
              onChange={(event) => {
                const value = event.target.value
                setGroupName(value)
                // Ao escolher um grupo já usado, a cor do grupo é reaproveitada.
                const match = groups.find((group) => group.name === value)
                if (match?.color) setColor(match.color)
              }}
            />
            <datalist id="task-group-options">
              {groups.map((group) => (
                <option key={group.name} value={group.name} />
              ))}
            </datalist>
            <p className="text-xs text-muted-foreground">
              Agrupa as atividades na coluna &quot;Grupo&quot; da tabela, sem criar linhas extras no gráfico.
            </p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="task-parent">Atividade pai</Label>
            <select
              id="task-parent"
              className="h-8 w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 py-1 text-base transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:cursor-not-allowed disabled:bg-input/50 disabled:opacity-50 md:text-sm dark:bg-input/30"
              value={parentId ?? ''}
              disabled={readOnly}
              onChange={(event) => setParentId(event.target.value === '' ? null : event.target.value)}
            >
              <option value="">Nenhuma (tarefas)</option>
              {parentOptions.map((option) => (
                <option key={option.id} value={option.id} disabled={option.isMilestone}>
                  {'— '.repeat(option.depth)}
                  {option.name}
                  {option.isMilestone ? ' (marco)' : ''}
                </option>
              ))}
            </select>
            <p className="text-xs text-muted-foreground">
              Atividades agrupadas formam um resumo: viram uma linha de grupo na tabela e uma barra no gráfico.
            </p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="task-description">Descrição</Label>
            <Textarea
              id="task-description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Detalhes, entregáveis, observações..."
              rows={3}
              disabled={readOnly}
            />
          </div>

          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="size-4 accent-primary"
              checked={isMilestone}
              onChange={(event) => setIsMilestone(event.target.checked)}
              disabled={milestoneDisabled}
            />
            <Milestone className="size-4 text-muted-foreground" aria-hidden="true" />
            <span>Marco (evento ou entrega pontual, sem duração)</span>
          </label>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="task-start">{isMilestone ? 'Data do marco' : 'Início'}</Label>
              <Input
                id="task-start"
                type="date"
                value={startDate}
                onChange={(event) => {
                  const value = event.target.value
                  setStartDate(value)
                  if (isMilestone) setEndDate(value)
                }}
                disabled={datesDisabled}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="task-end">Término</Label>
              <Input
                id="task-end"
                type="date"
                value={isMilestone && startDate ? startDate : endDate}
                onChange={(event) => setEndDate(event.target.value)}
                disabled={datesDisabled || isMilestone}
                min={startDate || undefined}
              />
            </div>
          </div>

          {isSummary ? (
            <p className="text-xs text-muted-foreground">
              O período desta atividade é preservado e expandido para abranger as subtarefas.
            </p>
          ) : null}

          <div className="space-y-1.5">
            <Label htmlFor="task-progress">Progresso (%)</Label>
            <Input
              id="task-progress"
              type="number"
              min={0}
              max={100}
              step={1}
              value={isMilestone ? '0' : progress}
              onChange={(event) => setProgress(event.target.value)}
              disabled={readOnly || isMilestone}
            />
          </div>

          <div className="space-y-2">
            <Label>Cor de identificação</Label>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setColor(null)}
                disabled={readOnly}
                className={
                  'inline-flex h-7 items-center rounded-md border px-2 text-xs transition-colors disabled:opacity-50 ' +
                  (color === null ? 'border-primary bg-primary/10 text-foreground' : 'border-border text-muted-foreground hover:bg-muted')
                }
              >
                Padrão
              </button>
              {TASK_COLOR_PALETTE.map((swatch) => (
                <button
                  key={swatch}
                  type="button"
                  onClick={() => setColor(swatch)}
                  disabled={readOnly}
                  aria-label={'Selecionar cor ' + swatch}
                  aria-pressed={color === swatch}
                  className={
                    'size-7 rounded-md ring-offset-2 ring-offset-background transition-all disabled:opacity-50 ' +
                    (color === swatch ? 'ring-2 ring-ring' : 'ring-1 ring-foreground/10')
                  }
                  style={{ backgroundColor: swatch }}
                />
              ))}
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {readOnly ? 'Fechar' : 'Cancelar'}
            </Button>
            {readOnly ? null : (
              <Button type="submit">
                {mode === 'create' ? 'Criar atividade' : 'Salvar alterações'}
              </Button>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
