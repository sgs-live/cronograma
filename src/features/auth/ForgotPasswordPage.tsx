import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, CircleAlert, LoaderCircle, Mail, MailCheck } from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useAuth } from './auth-context'
import { AuthLayout } from './AuthLayout'

export function ForgotPasswordPage() {
  const { requestPasswordReset } = useAuth()
  const [email, setEmail] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [sentTo, setSentTo] = useState<string | null>(null)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)

    if (!email.trim()) {
      setError('Informe o e-mail cadastrado.')
      return
    }

    setIsSubmitting(true)
    const result = await requestPasswordReset(email)
    setIsSubmitting(false)

    if (result.error) {
      setError(result.error)
      return
    }

    setSentTo(email.trim().toLowerCase())
  }

  if (sentTo) {
    return (
      <AuthLayout title="Verifique seu e-mail" description="Enviamos as instruções para redefinir sua senha.">
        <div className="space-y-5">
          <div className="flex items-start gap-3 rounded-lg border bg-muted/40 p-4">
            <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg bg-background text-primary ring-1 ring-foreground/10">
              <MailCheck className="size-4" aria-hidden="true" />
            </span>
            <div className="space-y-1 text-sm">
              <p className="font-medium">Link de recuperação enviado</p>
              <p className="leading-relaxed text-muted-foreground">
                Se existir uma conta para <span className="font-medium text-foreground">{sentTo}</span>, você receberá um
                e-mail com o link para criar uma nova senha. O link tem validade limitada.
              </p>
            </div>
          </div>
          <Button nativeButton={false} render={<Link to="/login" />} variant="outline" className="gt-outline w-full py-3.5">
            <ArrowLeft aria-hidden="true" />
            Voltar para o login
          </Button>
          <p className="text-center text-xs text-muted-foreground">
            Não recebeu? Verifique o spam ou{' '}
            <button
              type="button"
              onClick={() => setSentTo(null)}
              className="font-medium text-foreground underline-offset-4 hover:underline"
            >
              tente outro e-mail
            </button>
            .
          </p>
        </div>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout title="Recuperar senha" description="Informe seu e-mail para receber o link de redefinição de senha.">
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {error ? (
          <Alert variant="destructive">
            <CircleAlert aria-hidden="true" />
            <AlertTitle>Não foi possível enviar</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}

        <div className="space-y-1.5">
          <Label htmlFor="email">E-mail</Label>
          <div className="relative">
            <Mail
              className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              placeholder="nome@instituicao.gov.br"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="h-9 pl-8"
              disabled={isSubmitting}
              required
            />
          </div>
        </div>

        <Button type="submit" className="gt-primary w-full" disabled={isSubmitting}>
          {isSubmitting ? (
            <>
              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              Enviando...
            </>
          ) : (
            'Enviar link de recuperação'
          )}
        </Button>

        <Button nativeButton={false} render={<Link to="/login" />} variant="ghost" className="gt-ghost w-full py-3">
          <ArrowLeft aria-hidden="true" />
          Voltar para o login
        </Button>
      </form>
    </AuthLayout>
  )
}
