import { useState } from 'react'
import { Check, Palette, Plus, Trash2, X } from 'lucide-react'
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
import { GROUP_PALETTE } from '@/domain/groups'
import type { GroupRow } from '@/types/domain'

interface GroupsDialogProps {
  groups: GroupRow[]
  /** Quantidade de atividades por grupo. */
  taskCounts: Map<string, number>
  /** Somente proprietário e editores podem criar, renomear ou colorir grupos. */
  canEdit: boolean
  busy: boolean
  error: string | null
  onCreate: (name: string, color: string) => void
  onRename: (groupId: string, name: string) => void
  onRecolor: (groupId: string, color: string) => void
  onDelete: (groupId: string) => void
  onClose: () => void
}

function ColorPalette({
  selected,
  onSelect,
  disabled,
}: {
  selected: string
  onSelect: (color: string) => void
  disabled: boolean
}) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {GROUP_PALETTE.map((swatch) => (
        <button
          key={swatch}
          type="button"
          onClick={() => onSelect(swatch)}
          disabled={disabled}
          aria-label={'Selecionar cor ' + swatch}
          aria-pressed={selected === swatch}
          className={
            'size-6 rounded-md ring-offset-2 ring-offset-background transition-all disabled:opacity-50 ' +
            (selected === swatch ? 'ring-2 ring-ring' : 'ring-1 ring-foreground/10')
          }
          style={{ backgroundColor: swatch }}
        />
      ))}
    </div>
  )
}

/**
 * Painel de grupos do cronograma.
 *
 * É aqui que a cor de cada grupo é definida: a cor do grupo é a cor das
 * atividades que pertencem a ele (parte concluída sólida, parte pendente
 * translúcida).
 */
export function GroupsDialog({
  groups,
  taskCounts,
  canEdit,
  busy,
  error,
  onCreate,
  onRename,
  onRecolor,
  onDelete,
  onClose,
}: GroupsDialogProps) {
  const [newName, setNewName] = useState('')
  const [newColor, setNewColor] = useState<string>(GROUP_PALETTE[0])
  const [paletteFor, setPaletteFor] = useState<string | null>(null)
  const [pendingDelete, setPendingDelete] = useState<string | null>(null)

  function handleCreate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const name = newName.trim()
    if (!name) return
    onCreate(name, newColor)
    setNewName('')
    setNewColor(GROUP_PALETTE[0])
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
          <DialogTitle>Grupos do cronograma</DialogTitle>
          <DialogDescription>
            A cor definida aqui é a cor das atividades do grupo. Na barra do gráfico a parte concluída aparece sólida e
            a parte pendente translúcida.
          </DialogDescription>
        </DialogHeader>

        {error ? (
          <Alert variant="destructive">
            <AlertTitle>Não foi possível salvar</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}

        <div className="max-h-80 space-y-2 overflow-y-auto pr-1">
          {groups.length === 0 ? (
            <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">
              Nenhum grupo criado ainda. As atividades sem grupo usam a cor neutra.
            </p>
          ) : null}

          {groups.map((group) => {
            const count = taskCounts.get(group.id) ?? 0
            const isPendingDelete = pendingDelete === group.id
            return (
              <div key={group.id} className="space-y-2 rounded-lg border p-2.5">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPaletteFor((current) => (current === group.id ? null : group.id))}
                    disabled={!canEdit || busy}
                    title="Alterar a cor do grupo"
                    aria-label={'Alterar a cor do grupo ' + group.name}
                    aria-expanded={paletteFor === group.id}
                    className="size-7 shrink-0 rounded-md ring-offset-2 ring-offset-background transition-all disabled:opacity-50 ring-1 ring-foreground/10"
                    style={{ backgroundColor: group.color }}
                  />
                  <Input
                    key={group.id + ':' + group.name}
                    defaultValue={group.name}
                    readOnly={!canEdit}
                    maxLength={120}
                    aria-label={'Nome do grupo ' + group.name}
                    className="h-8 flex-1"
                    onBlur={(event) => {
                      const name = event.target.value.trim()
                      if (name && name !== group.name) onRename(group.id, name)
                    }}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') event.currentTarget.blur()
                    }}
                  />
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {count} {count === 1 ? 'atividade' : 'atividades'}
                  </span>
                  {canEdit ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      title={'Excluir o grupo ' + group.name}
                      aria-label={'Excluir o grupo ' + group.name}
                      onClick={() => setPendingDelete(group.id)}
                      className="text-destructive hover:text-destructive"
                    >
                      <Trash2 aria-hidden="true" />
                    </Button>
                  ) : null}
                </div>

                {paletteFor === group.id ? (
                  <ColorPalette
                    selected={group.color}
                    onSelect={(color) => {
                      setPaletteFor(null)
                      onRecolor(group.id, color)
                    }}
                    disabled={busy}
                  />
                ) : null}

                {isPendingDelete ? (
                  <div className="flex flex-wrap items-center gap-2 rounded-md bg-destructive/10 p-2">
                    <p className="flex-1 text-xs text-muted-foreground">
                      Excluir o grupo? As {count} {count === 1 ? 'atividade fica' : 'atividades ficam'} sem grupo e usam
                      a cor neutra.
                    </p>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setPendingDelete(null)}
                    >
                      <X aria-hidden="true" />
                      Cancelar
                    </Button>
                    <Button
                      type="button"
                      variant="destructive"
                      size="sm"
                      disabled={busy}
                      onClick={() => {
                        setPendingDelete(null)
                        onDelete(group.id)
                      }}
                    >
                      <Check aria-hidden="true" />
                      Excluir
                    </Button>
                  </div>
                ) : null}
              </div>
            )
          })}
        </div>

        {canEdit ? (
          <form onSubmit={handleCreate} className="space-y-2 rounded-lg border border-dashed p-2.5">
            <div className="flex items-center gap-2">
              <Palette aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
              <Input
                value={newName}
                onChange={(event) => setNewName(event.target.value)}
                placeholder="Nome do novo grupo"
                maxLength={120}
                aria-label="Nome do novo grupo"
                className="h-8"
              />
              <Button type="submit" size="sm" disabled={busy || !newName.trim()}>
                <Plus aria-hidden="true" />
                Adicionar
              </Button>
            </div>
            <ColorPalette selected={newColor} onSelect={setNewColor} disabled={busy} />
          </form>
        ) : null}

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Fechar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
