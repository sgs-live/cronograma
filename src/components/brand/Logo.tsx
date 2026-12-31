import { BRAND } from './brand'
import { cn } from '@/lib/utils'

interface LogoProps {
  size?: number
  showName?: boolean
  className?: string
  nameClassName?: string
}

/**
 * Marca completa: símbolo + nome.
 *
 * O símbolo vem do kit de marca (bloco com gradiente azul -> violeta e o
 * desenho da linha do tempo); o nome acompanha o tamanho pedido.
 */
export function Logo({ size = 32, showName = true, className, nameClassName }: LogoProps) {
  return (
    <span className={cn('inline-flex items-center', className)} style={{ gap: size * 0.3 }}>
      <img src={BRAND.icon} width={size} height={size} alt={showName ? '' : BRAND.name} className="shrink-0" />
      {showName ? (
        <span
          className={cn('font-heading font-bold tracking-[-0.02em]', nameClassName)}
          style={{ fontSize: size * 0.55 }}
        >
          {BRAND.name}
        </span>
      ) : null}
    </span>
  )
}
