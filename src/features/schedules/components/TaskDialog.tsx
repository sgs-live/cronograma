import { useState, type FormEvent } from 'react'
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
import { isValidISODate } from '@/lib/dates'

export interface TaskDraft {
  name: string
  description: string
  start_date: string
  end_date: string
  progress: number
  color: string | null
  is_milestone: boolean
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
  onSubmit?: (draft: TaskDraft) => void
  onClose: () => void
}

export function TaskDialog({ mode, initial, parentName, taskHasChildren = false, onSubmit, onClose }: TaskDialogProps) {
  const readOnly = mode === 'view'
  const [name, setName] = useState(initial.name)
  const [description, setDescription] = useState(initial.description)
  const [startDate, setStartDate] = useState(initial.start_date)
  const [endDate, setEndDate] = useState(initial.end_date)
  const [progress, setProgress] = useState(String(initial.progress))
  const [color, setColor] = useState<string | null>(initial.color)
  const [isMilestone, setIsMilestone] = useState(initial.is_milestone)
  const [error, setError] = useState<string | null>(null)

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
              As datas desta atividade são calculadas automaticamente a partir das subtarefas.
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
