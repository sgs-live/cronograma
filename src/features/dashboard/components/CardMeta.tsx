import type { CardMetaRow } from '../domain/home'

interface CardMetaProps {
  rows: CardMetaRow[]
}

/** Bloco de fatos do card: ícone, rótulo em negrito e valor. */
export function CardMeta({ rows }: CardMetaProps) {
  return (
    <div className="bm-meta">
      {rows.map((row) => {
        const Icon = row.icon
        return (
          <div className="bm-meta-row" key={row.label}>
            <Icon aria-hidden="true" />
            <span className="bm-meta-label">{row.label}</span>
            <span className={row.tone ? 'bm-meta-value is-' + row.tone : 'bm-meta-value'}>{row.value}</span>
          </div>
        )
      })}
    </div>
  )
}
