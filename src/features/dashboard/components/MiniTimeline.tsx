import { isoDayNumber, monthTicks, type TimelineLine } from '../domain/home'

interface MiniTimelineProps {
  /** Todas as linhas: delimitam a escala (a escala não muda ao abrir uma atividade). */
  lines: TimelineLine[]
  /** As linhas que aparecem. */
  visibleLines: TimelineLine[]
  today: string
}

function shortDate(value: string): string {
  const [, month, day] = value.split('-')
  return day + '/' + month
}

/**
 * Miniatura da linha do tempo.
 *
 * A posição de cada barra usa a data real da atividade dentro do período do
 * cronograma — é a mesma conta do quadro principal, só que em miniatura.
 */
export function MiniTimeline({ lines, visibleLines, today }: MiniTimelineProps) {
  let min: string | null = null
  let max: string | null = null
  for (const line of lines) {
    if (line.start && (!min || line.start < min)) min = line.start
    if (line.end && (!max || line.end > max)) max = line.end
  }
  if (!min || !max) {
    return <p className="bm-panel-empty">Sem datas para desenhar a linha do tempo.</p>
  }

  const firstDay = isoDayNumber(min) ?? 0
  const lastDay = isoDayNumber(max) ?? firstDay + 1
  const span = Math.max(1, lastDay - firstDay)
  const position = (iso: string): number => ((isoDayNumber(iso) ?? firstDay) - firstDay) / span * 100

  const ticks = monthTicks(min, max)
  const todayPosition = position(today)
  const showToday = todayPosition >= 0 && todayPosition <= 100

  return (
    <div className="bm-tl">
      <div className="bm-tl-scale">
        <div className="bm-tl-scale-inner">
          {ticks.map((tick) => (
            <span key={tick.label + tick.year}>
              {tick.label}
              {tick.isFirst || tick.isYearStart ? (
                <span className="bm-tl-year">/{String(tick.year).slice(2)}</span>
              ) : null}
            </span>
          ))}
          {showToday ? (
            <span className="bm-tl-scale-today" style={{ left: todayPosition + '%' }}>
              hoje
            </span>
          ) : null}
        </div>
      </div>

      <div className="bm-tl-rows">
        {visibleLines.map((line) => {
          const todayLine = showToday ? (
            <span className="bm-tl-today" style={{ left: todayPosition + '%' }} />
          ) : null
          if (!line.start) {
            return (
              <div className="bm-tl-row" key={line.id}>
                <span className="bm-tl-label" title={line.name}>
                  {line.name}
                </span>
                <span className="bm-tl-track">{todayLine}</span>
              </div>
            )
          }
          const start = position(line.start)
          const end = line.end ? position(line.end) : start + 1
          const width = Math.max(1.5, end - start)
          const offset = Math.min(start, 100 - width)
          const chip =
            line.isGroup && line.labels.length > 0 ? (
              <span
                className="bm-tl-chip"
                style={{ left: offset + '%', background: line.color }}
                title={line.labels.join(', ')}
              >
                {line.labels[0]}
              </span>
            ) : null
          return (
            <div
              className={line.isGroup ? 'bm-tl-row bm-tl-row--group' : 'bm-tl-row bm-tl-row--sub'}
              key={line.id}
            >
              <span className="bm-tl-label" title={line.name}>
                {line.name}
              </span>
              <span className="bm-tl-track">
                {line.isMilestone ? (
                  <span
                    className="bm-tl-diamond"
                    style={{ left: offset + '%', background: line.color }}
                    title={line.name}
                  />
                ) : (
                  <span
                    className="bm-tl-bar"
                    style={{ left: offset + '%', width: width + '%', background: line.color }}
                  >
                    <span style={{ width: line.progress + '%' }} />
                  </span>
                )}
                {chip}
                {todayLine}
              </span>
            </div>
          )
        })}
      </div>

      <div className="bm-panel-foot">
        <span>{min === max ? shortDate(min) : shortDate(min) + ' → ' + shortDate(max)}</span>
        <span>{visibleLines.length} linhas</span>
      </div>
    </div>
  )
}
