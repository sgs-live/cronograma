import { ChartGantt } from 'lucide-react'
import { cn } from '@/lib/utils'

interface BrandMarkProps {
  className?: string
  iconClassName?: string
}

export function BrandMark({ className, iconClassName }: BrandMarkProps) {
  return (
    <span
      className={cn(
        'inline-flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-sm',
        className,
      )}
      aria-hidden="true"
    >
      <ChartGantt className={cn('size-5', iconClassName)} />
    </span>
  )
}
