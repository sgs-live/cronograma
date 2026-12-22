import { LoaderCircle } from 'lucide-react'

export function FullScreenLoader({ label = 'Carregando...' }: { label?: string }) {
  return (
    <div className="flex min-h-svh flex-col items-center justify-center gap-3 bg-background text-muted-foreground">
      <LoaderCircle className="size-6 animate-spin" aria-hidden="true" />
      <p className="text-sm" role="status">
        {label}
      </p>
    </div>
  )
}
