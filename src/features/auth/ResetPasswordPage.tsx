import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { CheckCircle2, CircleAlert, Eye, EyeOff, LoaderCircle, Lock } from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useAuth } from './auth-context'
import { AuthLayout } from './AuthLayout'

const MIN_PASSWORD_LENGTH = 6

export function ResetPasswordPage() {
  const { session, isLoading, updatePassword, signOut } = useAuth()
  const navigate = useNavigate()

  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isDone, setIsDone] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)

    if (password.length < MIN_PASSWORD_LENGTH) {
      setError('A nova senha deve ter pelo menos ' + MIN_PASSWORD_LENGTH + ' caracteres.')
      return
    }
    if (password !== confirmPassword) {
      setError('As senhas informadas não são iguais.')
      return
    }

    setIsSubmitting(true)
    const result = await updatePassword(password)
    if (result.error) {
      setIsSubmitting(false)
      setError(result.error)
      return
    }

    await signOut()
    setIsSubmitting(false)
    setIsDone(true)
  }

  if (isLoading) {
    return (
      <AuthLayout title="Redefinir senha">
        <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground" role="status">
          <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
          Validando o link...
        </div>
      </AuthLayout>
    )
  }

  if (isDone) {
    return (
      <AuthLayout title="Senha redefinida" description="Sua nova senha já está ativa.">
        <div className="space-y-5">
          <Alert>
            <CheckCircle2 aria-hidden="true" />
            <AlertTitle>Senha atualizada com sucesso</AlertTitle>
            <AlertDescription>Entre novamente utilizando a nova senha.</AlertDescription>
          </Alert>
          <Button size="lg" className="h-9 w-full" onClick={() => navigate('/login', { replace: true })}>
            Ir para o login
          </Button>
        </div>
      </AuthLayout>
    )
  }

  if (!session) {
    return (
      <AuthLayout title="Link inválido ou expirado" description="Não foi possível validar a recuperação de senha.">
        <div className="space-y-5">
          <Alert variant="destructive">
            <CircleAlert aria-hidden="true" />
            <AlertTitle>Link inválido ou expirado</AlertTitle>
            <AlertDescription>
              Solicite um novo link de recuperação e abra-o no mesmo navegador em que o pedido foi feito. Por
              segurança, os links têm validade limitada e só podem ser usados uma vez.
            </AlertDescription>
          </Alert>
          <Button nativeButton={false} render={<Link to="/forgot-password" />} size="lg" className="h-9 w-full">
            Solicitar novo link
          </Button>
          <Button nativeButton={false} render={<Link to="/login" />} variant="ghost" size="lg" className="h-9 w-full">
            Voltar para o login
          </Button>
        </div>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout title="Criar nova senha" description="Defina uma nova senha para acessar sua conta.">
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {error ? (
          <Alert variant="destructive">
            <CircleAlert aria-hidden="true" />
            <AlertTitle>Não foi possível alterar a senha</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}

        <div className="space-y-1.5">
          <Label htmlFor="new-password">Nova senha</Label>
          <div className="relative">
            <Lock
              className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              id="new-password"
              name="new-password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              placeholder="Mínimo de 6 caracteres"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="h-9 pr-9 pl-8"
              disabled={isSubmitting}
              required
              minLength={MIN_PASSWORD_LENGTH}
            />
            <button
              type="button"
              onClick={() => setShowPassword((visible) => !visible)}
              className="absolute right-1 top-1/2 inline-flex size-7 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
            >
              {showPassword ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}
            </button>
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="confirm-password">Confirmar nova senha</Label>
          <div className="relative">
            <Lock
              className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              id="confirm-password"
              name="confirm-password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              placeholder="Repita a nova senha"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              className="h-9 pl-8"
              disabled={isSubmitting}
              required
            />
          </div>
        </div>

        <Button type="submit" size="lg" className="h-9 w-full" disabled={isSubmitting}>
          {isSubmitting ? (
            <>
              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              Salvando...
            </>
          ) : (
            'Salvar nova senha'
          )}
        </Button>
      </form>
    </AuthLayout>
  )
}
