import { useEffect, useState, type FormEvent } from 'react'
import { CircleAlert, LoaderCircle, Mail, ShieldCheck, Trash2, UserPlus, Users } from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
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
import { formatDateTimeBR } from '@/lib/dates'
import {
  grantCompositionEditor,
  listCompositionEditors,
  revokeCompositionEditor,
} from '@/services/editors'
import type { EditorEntry, Profile } from '@/types/domain'

interface CompositionShareDialogProps {
  composition: {
    id: string
    name: string
    owner: Pick<Profile, 'id' | 'display_name' | 'email'> | null
  }
  onClose: () => void
  /** Avisa que a lista de editores mudou (o selo de papel se atualiza). */
  onChanged?: () => void
}

export function CompositionShareDialog({ composition, onClose, onChanged }: CompositionShareDialogProps) {
  const [editors, setEditors] = useState<EditorEntry[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [email, setEmail] = useState('')
  const [actionError, setActionError] = useState<string | null>(null)
  const [isGranting, setIsGranting] = useState(false)
  const [revokingId, setRevokingId] = useState<string | null>(null)

  const loadEditors = async () => {
    const data = await listCompositionEditors(composition.id)
    setEditors(data)
  }

  useEffect(() => {
    let cancelled = false
    listCompositionEditors(composition.id)
      .then((data) => {
        if (cancelled) return
        setEditors(data)
        setIsLoading(false)
      })
      .catch((err: unknown) => {
        if (cancelled) return
        setLoadError(err instanceof Error ? err.message : 'Não foi possível carregar os editores.')
        setIsLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [composition.id])

  async function handleGrant(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setActionError(null)
    const trimmed = email.trim()
    if (!trimmed) {
      setActionError('Informe o e-mail do usuário que deseja autorizar.')
      return
    }

    setIsGranting(true)
    try {
      await grantCompositionEditor(composition.id, trimmed)
      await loadEditors()
      setEmail('')
      onChanged?.()
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Não foi possível autorizar o usuário.')
    } finally {
      setIsGranting(false)
    }
  }

  async function handleRevoke(userId: string) {
    setActionError(null)
    setRevokingId(userId)
    try {
      await revokeCompositionEditor(composition.id, userId)
      await loadEditors()
      onChanged?.()
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Não foi possível revogar a autorização.')
    } finally {
      setRevokingId(null)
    }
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
          <DialogTitle>Compartilhar composição</DialogTitle>
          <DialogDescription>
            Todos os usuários autenticados podem visualizar a composição. A edição das configurações (nome, cronogramas,
            ordem, cores e visibilidade) é permitida ao proprietário e aos editores abaixo. Isso não concede edição nos
            cronogramas de origem.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="flex items-start gap-3 rounded-lg border bg-muted/40 p-3">
            <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
              <ShieldCheck className="size-4" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{composition.owner?.display_name ?? 'Proprietário'}</p>
              <p className="truncate text-xs text-muted-foreground">{composition.owner?.email ?? '—'}</p>
            </div>
            <Badge variant="secondary">Proprietário</Badge>
          </div>

          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <Users className="size-4 text-muted-foreground" aria-hidden="true" />
              <h3 className="text-sm font-medium">Editores autorizados</h3>
            </div>

            {loadError ? (
              <Alert variant="destructive">
                <CircleAlert aria-hidden="true" />
                <AlertTitle>Erro ao carregar</AlertTitle>
                <AlertDescription>{loadError}</AlertDescription>
              </Alert>
            ) : isLoading ? (
              <p className="flex items-center gap-2 py-2 text-sm text-muted-foreground">
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                Carregando editores...
              </p>
            ) : editors.length === 0 ? (
              <p className="rounded-lg border border-dashed px-3 py-4 text-center text-sm text-muted-foreground">
                Nenhum editor autorizado. Somente o proprietário pode alterar a composição.
              </p>
            ) : (
              <ul className="divide-y rounded-lg border">
                {editors.map((editor) => (
                  <li key={editor.editor_user_id} className="flex items-center gap-3 px-3 py-2.5">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{editor.display_name}</p>
                      <p className="truncate text-xs text-muted-foreground">{editor.authorized_email}</p>
                      <p className="text-[11px] text-muted-foreground">
                        Autorizado em {formatDateTimeBR(editor.created_at)}
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => void handleRevoke(editor.editor_user_id)}
                      disabled={revokingId === editor.editor_user_id}
                      aria-label={'Revogar autorização de ' + editor.display_name}
                    >
                      {revokingId === editor.editor_user_id ? (
                        <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <Trash2 aria-hidden="true" />
                      )}
                      Revogar
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {actionError ? (
            <Alert variant="destructive">
              <CircleAlert aria-hidden="true" />
              <AlertTitle>Ação não concluída</AlertTitle>
              <AlertDescription>{actionError}</AlertDescription>
            </Alert>
          ) : null}

          <form onSubmit={handleGrant} className="space-y-2" noValidate>
            <Label htmlFor="composition-share-email">Autorizar edição da composição por e-mail</Label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="relative flex-1">
                <Mail
                  className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  id="composition-share-email"
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="usuario@instituicao.gov.br"
                  className="pl-8"
                  disabled={isGranting}
                  autoComplete="off"
                />
              </div>
              <Button type="submit" disabled={isGranting}>
                {isGranting ? (
                  <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <UserPlus aria-hidden="true" />
                )}
                Autorizar
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              O e-mail precisa estar cadastrado no Supabase Auth. Você pode revogar a autorização a qualquer momento.
            </p>
          </form>
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Fechar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
