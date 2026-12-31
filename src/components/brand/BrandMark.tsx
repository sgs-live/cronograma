import { BRAND } from './brand'
import { cn } from '@/lib/utils'

interface BrandMarkProps {
  className?: string
  iconClassName?: string
}

/**
 * Só o símbolo da marca.
 *
 * O SVG do kit já traz o bloco com gradiente e o desenho da linha do tempo,
 * então o componente não redesenha nada: entrega o arquivo.
 */
export function BrandMark({ className, iconClassName }: BrandMarkProps) {
  return (
    <span className={cn('inline-flex size-9 shrink-0 items-center justify-center', className)} aria-hidden="true">
      <img src={BRAND.icon} alt="" className={cn('size-full', iconClassName)} />
    </span>
  )
}
