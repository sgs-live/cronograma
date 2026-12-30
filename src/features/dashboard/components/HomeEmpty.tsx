import type { ReactNode } from 'react'

interface HomeEmptyProps {
  icon: ReactNode
  title: string
  hint: string
  actionLabel: string
  onAction: () => void
  actionIcon?: ReactNode
}

/** Estado vazio em card tracejado, no lugar da grade. */
export function HomeEmpty({ icon, title, hint, actionLabel, onAction, actionIcon }: HomeEmptyProps) {
  return (
    <div className="bm-empty">
      <div className="bm-empty-icon" aria-hidden="true">
        {icon}
      </div>
      <h3>{title}</h3>
      <p>{hint}</p>
      <div className="bm-actions">
        <button type="button" className="bm-cta" onClick={onAction}>
          {actionIcon ?? icon}
          {actionLabel}
        </button>
      </div>
    </div>
  )
}
