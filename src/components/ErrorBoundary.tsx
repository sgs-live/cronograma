import { Component, type ErrorInfo, type ReactNode } from 'react'
import { CircleAlert, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'

interface ErrorBoundaryProps {
  children: ReactNode
}

interface ErrorBoundaryState {
  hasError: boolean
}

/**
 * Falha ao carregar uma rota sob demanda: o import dinâmico quebra quando o
 * pré-bundle do Vite está desatualizado (504 "Outdated Optimize Dep") ou quando
 * o chunk salvo no navegador não existe mais.
 */
const CHUNK_LOAD_ERROR_RE =
  /failed to fetch dynamically imported module|importing a module script failed|error loading dynamically imported module/i

/** Evita ciclo infinito de recarregamento: no máximo um reload por janela. */
const CHUNK_RELOAD_KEY = 'cronograma:chunk-reload-at'
const CHUNK_RELOAD_COOLDOWN_MS = 10_000

/** Captura erros inesperados de renderização e oferece recuperação amigável. */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Erro não tratado na interface:', error, info)

    // Um reload limpo recarrega o chunk com o pré-bundle atualizado do Vite.
    if (!CHUNK_LOAD_ERROR_RE.test(error.message)) return
    const lastReload = Number(sessionStorage.getItem(CHUNK_RELOAD_KEY) ?? 0)
    if (Date.now() - lastReload < CHUNK_RELOAD_COOLDOWN_MS) return
    sessionStorage.setItem(CHUNK_RELOAD_KEY, String(Date.now()))
    window.location.reload()
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-svh flex-col items-center justify-center gap-4 bg-background p-6 text-center">
          <span className="inline-flex size-12 items-center justify-center rounded-full bg-destructive/10 text-destructive">
            <CircleAlert className="size-5" aria-hidden="true" />
          </span>
          <div className="space-y-1">
            <h1 className="font-heading text-xl font-semibold">Algo deu errado</h1>
            <p className="max-w-md text-sm text-muted-foreground">
              Ocorreu um erro inesperado ao exibir esta tela. Recarregue a página para continuar; as alterações já salvas
              permanecem preservadas.
            </p>
          </div>
          <Button type="button" onClick={() => window.location.reload()}>
            <RefreshCw aria-hidden="true" />
            Recarregar página
          </Button>
        </div>
      )
    }
    return this.props.children
  }
}
