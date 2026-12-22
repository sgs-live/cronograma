import { useState, type FormEvent } from 'react'
import { CircleAlert, Layers, LoaderCircle } from 'lucide-react'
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
import type { ProjectWithOwner } from '@/types/domain'

interface CompositionCreateDialogProps {
  projects: ProjectWithOwner[]
  onSubmit: (values: { name: string; description: string; projectIds: string[] }) => Promise<string | null>
  onClose: () => void
}

export function CompositionCreateDialog({ projects, onSubmit, onClose }: CompositionCreateDialogProps) {
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  function toggleProject(projectId: string) {
    setSelectedIds((prev) => (prev.includes(projectId) ? prev.filter((id) => id !== projectId) : [...prev, projectId]))
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)

    const trimmedName = name.trim()
    if (!trimmedName) {
      setError('Informe o nome da composição.')
      return
    }
    if (selectedIds.length < 2) {
      setError('Selecione pelo menos dois cronogramas para compor a visualização.')
      return
    }

    setIsSubmitting(true)
    const submitError = await onSubmit({ name: trimmedName, description: description.trim(), projectIds: selectedIds })
    setIsSubmitting(false)

    if (submitError) {
      setError(submitError)
      return
    }
    onClose()
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !isSubmitting) onClose()
      }}
    >
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Nova composição</DialogTitle>
          <DialogDescription>
            Combine dois ou mais cronogramas em uma única linha do tempo. Os cronogramas de origem não são alterados.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          {error ? (
            <Alert variant="destructive">
              <CircleAlert aria-hidden="true" />
              <AlertTitle>Não foi possível criar</AlertTitle>
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}

          <div className="space-y-1.5">
            <Label htmlFor="composition-name">Nome</Label>
            <Input
              id="composition-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Ex.: Obra completa — 2026"
              maxLength={200}
              disabled={isSubmitting}
              required
              autoFocus
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="composition-description">Descrição</Label>
            <Textarea
              id="composition-description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Objetivo da análise (opcional)"
              rows={2}
              disabled={isSubmitting}
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <Label>Cronogramas</Label>
              <span className="text-xs text-muted-foreground">
                {selectedIds.length} selecionado(s) — mínimo 2
              </span>
            </div>
            {projects.length < 2 ? (
              <p className="rounded-lg border border-dashed px-3 py-4 text-sm text-muted-foreground">
                É necessário ter pelo menos dois cronogramas disponíveis para criar uma composição.
              </p>
            ) : (
              <ul className="max-h-60 space-y-1.5 overflow-y-auto rounded-lg border p-2">
                {projects.map((project) => {
                  const order = selectedIds.indexOf(project.id)
                  const selected = order >= 0
                  return (
                    <li key={project.id}>
                      <label
                        className={
                          'flex cursor-pointer items-center gap-3 rounded-md border px-2.5 py-2 text-sm transition-colors ' +
                          (selected ? 'border-primary/40 bg-primary/5' : 'border-transparent hover:bg-muted/60')
                        }
                      >
                        <input
                          type="checkbox"
                          className="size-4 accent-primary"
                          checked={selected}
                          onChange={() => toggleProject(project.id)}
                          disabled={isSubmitting}
                        />
                        <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
                          <Layers className="size-3.5" aria-hidden="true" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium">{project.name}</span>
                          <span className="block truncate text-xs text-muted-foreground">
                            Proprietário: {project.owner?.display_name ?? '—'}
                          </span>
                        </span>
                        {selected ? (
                          <span className="inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-primary text-[11px] font-semibold text-primary-foreground">
                            {order + 1}
                          </span>
                        ) : null}
                      </label>
                    </li>
                  )
                })}
              </ul>
            )}
            <p className="text-xs text-muted-foreground">
              A ordem de seleção define a ordem inicial dos grupos na linha do tempo e pode ser alterada depois.
            </p>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={isSubmitting}>
              Cancelar
            </Button>
            <Button type="submit" disabled={isSubmitting || projects.length < 2}>
              {isSubmitting ? (
                <>
                  <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                  Criando...
                </>
              ) : (
                'Criar composição'
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
