import { ChevronDown } from 'lucide-react'
import type { TimelineRow } from '@/domain/timeline'
import type { ActivityGroup, ActivitySort } from '../domain/home'
import { formatPeriod } from '../domain/home'

interface ActivityTreeProps {
  groups: ActivityGroup[]
  expanded: ReadonlySet<string>
  onToggle: (id: string) => void
  sort: ActivitySort
  onSortChange: (sort: ActivitySort) => void
  /** Quantidade de linhas do cronograma (atividades e subtarefas). */
  total: number
  /** Quantas linhas estão fora da tela. */
  visible: number
  /** Quantas linhas não têm data. */
  withoutDate: number
}

function sectorTags(labels: string[]) {
  if (labels.length === 0) return null
  const shown = labels.slice(0, 2)
  const rest = labels.length - shown.length
  return (
    <span className="bm-tags">
      {shown.map((label) => (
        <span className="bm-tag" key={label}>
          {label}
        </span>
      ))}
      {rest > 0 ? <span className="bm-tag bm-tag--more">+{rest}</span> : null}
    </span>
  )
}

interface ActivityRowProps {
  row: TimelineRow
  ordinal: number
  isGroup: boolean
  expanded: boolean
  onToggle: (id: string) => void
}

function ActivityRow({ row, ordinal, isGroup, expanded, onToggle }: ActivityRowProps) {
  return (
    <div className={isGroup ? 'bm-row bm-row--group' : 'bm-row bm-row--sub'}>
      {isGroup ? (
        <button
          type="button"
          className={expanded ? 'bm-toggle' : 'bm-toggle is-closed'}
          aria-expanded={expanded}
          aria-label={'Abrir as subtarefas de ' + row.title}
          title={expanded ? 'Recolher as subtarefas' : 'Abrir as subtarefas'}
          onClick={() => onToggle(row.id)}
        >
          <ChevronDown aria-hidden="true" />
        </button>
      ) : (
        <span className="bm-dot" style={{ background: row.color }} aria-hidden="true" />
      )}
      {isGroup ? (
        <span className="bm-dot" style={{ background: row.color }} aria-hidden="true" />
      ) : null}
      <span className="bm-row-main">
        {isGroup ? <span className="bm-num">{ordinal}</span> : null}
        <span className="bm-name" title={row.title}>
          {row.title}
        </span>
        {isGroup ? sectorTags(row.labels) : null}
      </span>
      <span className="bm-row-side">
        <span className="bm-period">{formatPeriod(row.start, row.end)}</span>
        <span className="bm-prog">
          <span className="bm-prog-track">
            <span
              className="bm-prog-fill"
              style={{ width: row.progress + '%', background: row.groupColor }}
            />
          </span>
          <span className="bm-prog-value">{row.progress}%</span>
        </span>
      </span>
    </div>
  )
}

/**
 * Aba "Atividades": a árvore do cronograma.
 *
 * A lista é o índice do cronograma — a mesma ordem do quadro, com as
 * subtarefas recolhidas por padrão.
 */
export function ActivityTree({
  groups,
  expanded,
  onToggle,
  sort,
  onSortChange,
  total,
  visible,
  withoutDate,
}: ActivityTreeProps) {
  const rows: Array<{ row: TimelineRow; ordinal: number; isGroup: boolean }> = []
  for (const entry of groups) {
    rows.push({ row: entry.group, ordinal: entry.ordinal, isGroup: true })
    if (!expanded.has(entry.group.id)) continue
    for (const child of entry.children) {
      rows.push({ row: child, ordinal: 0, isGroup: false })
    }
  }

  const subtasks = groups.reduce((total2, entry) => total2 + entry.children.length, 0)

  return (
    <>
      <div className="bm-tabbar">
        <span className="bm-tabbar-count">
          {groups.length} atividades · {subtasks} subtarefas
        </span>
        <span className="bm-tabbar-tools">
          <select
            className="bm-select"
            value={sort}
            aria-label="Ordenar as atividades"
            onChange={(event) => onSortChange(event.target.value as ActivitySort)}
          >
            <option value="board">Ordem do quadro</option>
            <option value="start">Data de início</option>
            <option value="progress">Progresso</option>
          </select>
        </span>
      </div>

      <div className="bm-tree">
        {rows.map((entry) => (
          <ActivityRow
            key={entry.row.id}
            row={entry.row}
            ordinal={entry.ordinal}
            isGroup={entry.isGroup}
            expanded={expanded.has(entry.row.id)}
            onToggle={onToggle}
          />
        ))}
      </div>

      <div className="bm-panel-foot">
        <span>
          {visible} de {total} linhas
        </span>
        <span>{withoutDate} sem data</span>
      </div>
    </>
  )
}
