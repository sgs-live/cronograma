import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { PENDING_BAR_OPACITY, withAlpha } from '@/domain/colors'
import { todayISO } from '@/lib/dates'
import {
  type TimelineRow,
  type TimelineScale,
  TIMELINE_RIGHT_PADDING,
  buildTimelineScale,
  dayIndex,
  dateFromDayIndex,
  findLinkTarget,
  fitTimelineRows,
  xOfDate,
  xOfEnd,
} from '@/domain/timeline'

export interface TimelineBoardProps {
  rows: TimelineRow[]
  /** Nome exibido no cabeçalho da coluna de atividades. */
  title: string
  selectedIds: string[]
  collapsedIds: ReadonlySet<string>
  readonly: boolean
  /** Dependências a desenhar (id da predecessora e da sucessora). */
  links: { id: string; source: string; target: string }[]
  onSelect: (id: string) => void
  onOpenTask: (id: string) => void
  onToggleCollapse: (id: string) => void
  /** Move a atividade no tempo. */
  onMove: (id: string, start: string, end: string) => void
  /** Redimensiona o período da atividade. */
  onResize: (id: string, start: string, end: string) => void
  /** Cria uma dependência entre duas atividades. */
  onCreateLink: (sourceId: string, targetId: string) => void
  onDeleteLink: (id: string) => void
  /** Abre os detalhes da atividade (clique no chip, sem arrasto). */
  onOpenDetails: (id: string) => void
}

const MONTH_HEADER_HEIGHT = 30
const WEEK_HEADER_HEIGHT = 26
const HEADER_HEIGHT = MONTH_HEADER_HEIGHT + WEEK_HEADER_HEIGHT
const TASK_BAR_HEIGHT = 16
const SUBTASK_BAR_HEIGHT = 9
const HANDLE_WIDTH = 8

type DragMode = 'move' | 'resize-start' | 'resize-end' | 'link'

interface DragState {
  mode: DragMode
  taskId: string
  originX: number
  originY: number
  start: string
  end: string
  pointerX: number
  pointerY: number
}

interface RowBox {
  id: string
  x: number
  width: number
  y: number
  height: number
  row: TimelineRow
}

/**
 * Quadro do cronograma: coluna de atividades à esquerda e linha do tempo à
 * direita, no formato do desenho de referência (meses com W1..W4, linha da
 * tarefa atravessando a faixa e as subtarefas abaixo, mais claras).
 */
export function TimelineBoard(props: TimelineBoardProps) {
  const { rows, title, selectedIds, collapsedIds, readonly, links } = props
  const [drag, setDrag] = useState<DragState | null>(null)
  const dragRef = useRef<DragState | null>(null)
  const canvasRef = useRef<SVGSVGElement | null>(null)
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const sideRef = useRef<HTMLDivElement | null>(null)
  const [viewport, setViewport] = useState({ width: 0, height: 0, sideWidth: 0 })

  const selected = useMemo(() => new Set(selectedIds), [selectedIds])

  // Mede a área disponível: o quadro ocupa todo o espaço da tela e o que
  // sobra vira rolagem (horizontal nos meses, vertical nas linhas).
  useEffect(() => {
    const element = scrollRef.current
    if (!element) return
    const measure = () => {
      // clientWidth/clientHeight já descontam as barras de rolagem.
      const next = {
        width: element.clientWidth,
        height: element.clientHeight,
        sideWidth: sideRef.current?.offsetWidth ?? 0,
      }
      setViewport((prev) =>
        prev.width === next.width && prev.height === next.height && prev.sideWidth === next.sideWidth
          ? prev
          : next,
      )
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  // Linhas: crescem até ocuparem a altura disponível; acima do limite, rolam.
  const fittedRows = useMemo(
    () => fitTimelineRows(rows, viewport.height - HEADER_HEIGHT),
    [rows, viewport.height],
  )
  // Meses: dividem a largura disponível; acima do limite, a linha do tempo rola.
  // A margem de 2px evita que o conteúdo ultrapasse a área por fração de pixel
  // (o que faria a barra de rolagem horizontal oscilar).
  const scale = useMemo(
    () => buildTimelineScale(fittedRows, Math.max(0, viewport.width - viewport.sideWidth - 2)),
    [fittedRows, viewport.width, viewport.sideWidth],
  )

  const { boxes, totalHeight } = useMemo(() => {
    const list: RowBox[] = []
    let y = 0
    for (const row of fittedRows) {
      const start = row.start
      const end = row.end
      const x = start ? xOfDate(scale, start) : 0
      const width = start && end ? xOfEnd(scale, end) - x : 0
      list.push({ id: row.id, x, width, y, height: row.height, row })
      y += row.height
    }
    return { boxes: list, totalHeight: y }
  }, [fittedRows, scale])

  const boxById = useMemo(() => new Map(boxes.map((box) => [box.id, box])), [boxes])

  // Respiro à direita: o desenho do gráfico termina antes da borda, para que a
  // barra e o ponto de dependência não fiquem cortados.
  const contentWidth = scale.width + TIMELINE_RIGHT_PADDING

  const pointerPosition = useCallback((event: PointerEvent | React.PointerEvent): { x: number; y: number } => {
    const svg = canvasRef.current
    if (!svg) return { x: 0, y: 0 }
    const rect = svg.getBoundingClientRect()
    return { x: event.clientX - rect.left, y: event.clientY - rect.top }
  }, [])

  const beginDrag = useCallback(
    (mode: DragMode, box: RowBox, event: React.PointerEvent) => {
      if (readonly || !box.row.start || !box.row.end) return
      const position = pointerPosition(event)
      const state: DragState = {
        mode,
        taskId: box.id,
        originX: position.x,
        originY: position.y,
        start: box.row.start,
        end: box.row.end,
        pointerX: position.x,
        pointerY: position.y,
      }
      dragRef.current = state
      setDrag(state)
      event.preventDefault()
    },
    [pointerPosition, readonly],
  )

  const handlePointerMove = useCallback(
    (event: PointerEvent) => {
      const state = dragRef.current
      if (!state) return
      const position = pointerPosition(event)
      const days = Math.round((position.x - state.originX) / pixelsPerDay(scale))
      const next: DragState = { ...state, pointerX: position.x, pointerY: position.y }
      dragRef.current = next
      setDrag(next)

      if (state.mode === 'move') {
        props.onMove(state.taskId, dateFromDayIndex(dayIndex(state.start) + days), dateFromDayIndex(dayIndex(state.end) + days))
      } else if (state.mode === 'resize-start') {
        props.onResize(state.taskId, dateFromDayIndex(dayIndex(state.start) + days), state.end)
      } else if (state.mode === 'resize-end') {
        props.onResize(state.taskId, state.start, dateFromDayIndex(dayIndex(state.end) + days))
      }
    },
    [pointerPosition, props, scale],
  )

  const handlePointerUp = useCallback(
    (event: PointerEvent) => {
      const state = dragRef.current
      dragRef.current = null
      setDrag(null)
      if (!state) return

      // Clique no chip (sem arrasto): abre os detalhes da atividade.
      if (state.mode === 'move') {
        const movedX = Math.abs(state.pointerX - state.originX)
        const movedY = Math.abs(state.pointerY - state.originY)
        if (movedX < 4 && movedY < 4) props.onOpenDetails(state.taskId)
        return
      }

      if (state.mode !== 'link') return

      // Vínculo: a atividade sob o cursor é a sucessora.
      const position = pointerPosition(event)
      const targetId = findLinkTarget(boxes, position.x, position.y)
      if (targetId && targetId !== state.taskId) {
        props.onCreateLink(state.taskId, targetId)
      }
    },
    [boxes, pointerPosition, props],
  )

  const todayX = useMemo(() => {
    const today = todayISO()
    const month = scale.months.find((item) => item.startISO <= today && today <= item.endISO)
    if (!month) return null
    return xOfDate(scale, today)
  }, [scale])

  return (
    <div className="cg-board">
      <div className="cg-board-scroll" ref={scrollRef}>
        <div className="cg-board-inner">
          {/* Coluna de atividades */}
          <div className="cg-board-side" ref={sideRef}>
            <div className="cg-board-side-head">{title}</div>
            {fittedRows.map((row) => {
              const isSelected = selected.has(row.id)
              return (
                <div
                  key={row.id}
                  className={
                    'cg-board-row ' +
                    (row.kind === 'task' ? 'cg-board-row-task' : 'cg-board-row-subtask') +
                    (isSelected ? ' cg-board-row-selected' : '')
                  }
                  style={{ height: row.height }}
                  onClick={() => props.onSelect(row.id)}
                  onDoubleClick={() => props.onOpenTask(row.id)}
                >
                  {row.kind === 'task' && row.hasChildren ? (
                    <button
                      type="button"
                      className="cg-board-chevron"
                      aria-label={collapsedIds.has(row.id) ? 'Expandir subtarefas' : 'Recolher subtarefas'}
                      onClick={(event) => {
                        event.stopPropagation()
                        props.onToggleCollapse(row.id)
                      }}
                    >
                      {collapsedIds.has(row.id) ? (
                        <ChevronRight aria-hidden="true" />
                      ) : (
                        <ChevronDown aria-hidden="true" />
                      )}
                    </button>
                  ) : null}
                  <span className="cg-board-row-name">{row.title}</span>
                </div>
              )
            })}
          </div>

          {/* Linha do tempo */}
          <div>
            <div className="cg-board-scale" style={{ width: contentWidth, height: HEADER_HEIGHT }}>
              {scale.months.map((month) => (
                <div
                  key={month.key}
                  className="cg-board-month"
                  style={{ left: month.x, width: month.width }}
                >
                  {month.label}
                </div>
              ))}
              {scale.months.map((month) =>
                [0, 1, 2, 3].map((index) => (
                  <div
                    key={month.key + '-W' + index}
                    className="cg-board-week"
                    style={{
                      left: month.x + (index / 4) * month.width,
                      width: month.width / 4,
                    }}
                  >
                    W{index + 1}
                  </div>
                )),
              )}
            </div>

            <svg
              ref={canvasRef}
              className="cg-board-canvas"
              width={contentWidth}
              height={totalHeight}
              role="img"
              aria-label="Linha do tempo do cronograma"
              onPointerMove={(event) => {
                if (dragRef.current) handlePointerMove(event.nativeEvent)
              }}
              onPointerUp={(event) => {
                if (dragRef.current) handlePointerUp(event.nativeEvent)
              }}
            >
              {/* Grade vertical */}
              <g>
                {scale.months.map((month) => (
                  <line
                    key={month.key}
                    x1={month.x}
                    y1={0}
                    x2={month.x}
                    y2={totalHeight}
                    className="cg-grid-line"
                  />
                ))}
                {scale.months.map((month) =>
                  [1, 2, 3].map((index) => (
                    <line
                      key={month.key + '-W' + index}
                      x1={month.x + (index / 4) * month.width}
                      y1={0}
                      x2={month.x + (index / 4) * month.width}
                      y2={totalHeight}
                      className="cg-grid-line"
                      opacity={0.35}
                    />
                  )),
                )}
                {todayX !== null ? (
                  <line x1={todayX} y1={0} x2={todayX} y2={totalHeight} className="cg-today-line" />
                ) : null}
              </g>

              {/* Linha de cada linha: atravessa a faixa inteira (tarefa e subtarefa) */}
              {boxes.map((box) => (
                <line
                  key={'line-' + box.id}
                  x1={0}
                  y1={box.y + box.height / 2}
                  x2={scale.width}
                  y2={box.y + box.height / 2}
                  className="cg-row-line"
                />
              ))}

              {/* Elos de dependência entre subtarefas (desenhados sob as barras) */}
              <g>
                {links.map((link) => {
                  const from = boxById.get(link.source)
                  const to = boxById.get(link.target)
                  if (!from || !to) return null
                  const x1 = from.x + from.width
                  const y1 = from.y + from.height / 2
                  const x2 = to.x
                  const y2 = to.y + to.height / 2
                  const elbow = Math.max(x1 + 12, x2 - 12)
                  return (
                    <path
                      key={link.id}
                      d={'M ' + x1 + ' ' + y1 + ' H ' + elbow + ' V ' + y2 + ' H ' + x2}
                      className="cg-elbow"
                      stroke={from.row.color}
                    />
                  )
                })}
              </g>

              {/* Barras */}
              <g>
                {boxes.map((box) => {
                  const row = box.row
                  if (!row.start || !row.end) return null
                  const isTask = row.kind === 'task'
                  const barHeight = isTask ? TASK_BAR_HEIGHT : SUBTASK_BAR_HEIGHT
                  const centerY = box.y + box.height / 2
                  const barY = centerY - barHeight / 2
                  const progress = Math.min(100, Math.max(0, row.progress))
                  const doneWidth = (box.width * progress) / 100
                  const isSelected = selected.has(row.id)
                  return (
                    <g key={row.id} className="cg-bar-group">
                      {isTask && row.label ? (
                        // O responsável acompanha a barra (e não o topo da linha):
                        // com as linhas de altura dinâmica, a distância entre o
                        // texto e a barra mudaria a cada redimensionamento.
                        <text x={box.x} y={Math.max(barY - 3, box.y + 10)} className="cg-bar-label">
                          {row.label}
                        </text>
                      ) : null}
                      {/* Barra: parte concluída sólida, parte pendente translúcida. */}
                      <rect
                        x={box.x}
                        y={barY}
                        width={Math.max(box.width, 3)}
                        height={barHeight}
                        rx={barHeight / 2}
                        className={'cg-bar' + (isSelected ? ' cg-bar-selected' : '')}
                        fill={withAlpha(row.color, PENDING_BAR_OPACITY)}
                        onPointerDown={(event) => {
                          props.onSelect(row.id)
                          beginDrag('move', box, event)
                        }}
                        onDoubleClick={() => props.onOpenTask(row.id)}
                      />
                      {/* Parte concluída: sólida, sobre a barra translúcida. */}
                      {progress > 0 ? (
                        <rect
                          x={box.x}
                          y={barY}
                          width={Math.max(doneWidth, 0)}
                          height={barHeight}
                          rx={barHeight / 2}
                          fill={row.color}
                          pointerEvents="none"
                        />
                      ) : null}
                      {readonly ? null : (
                        <>
                          {/* A barra da tarefa é o resumo do conjunto: só as subtarefas
                              têm punhos de redimensionamento. */}
                          {row.kind === 'subtask' ? (
                            <>
                              <rect
                                x={box.x - HANDLE_WIDTH / 2}
                                y={barY}
                                width={HANDLE_WIDTH}
                                height={barHeight}
                                className="cg-bar-handle"
                                onPointerDown={(event) => {
                                  props.onSelect(row.id)
                                  beginDrag('resize-start', box, event)
                                }}
                              />
                              <rect
                                x={box.x + box.width - HANDLE_WIDTH / 2}
                                y={barY}
                                width={HANDLE_WIDTH}
                                height={barHeight}
                                className="cg-bar-handle"
                                onPointerDown={(event) => {
                                  props.onSelect(row.id)
                                  beginDrag('resize-end', box, event)
                                }}
                              />
                            </>
                          ) : null}
                          <circle
                            cx={box.x + box.width}
                            cy={barY - 5}
                            r={3.5}
                            fill="#eaf1f8"
                            className="cg-link-create"
                            onPointerDown={(event) => {
                              const position = pointerPosition(event)
                              const state: DragState = {
                                mode: 'link',
                                taskId: box.id,
                                originX: position.x,
                                originY: position.y,
                                start: row.start ?? '',
                                end: row.end ?? '',
                                pointerX: position.x,
                                pointerY: position.y,
                              }
                              dragRef.current = state
                              setDrag(state)
                              event.preventDefault()
                            }}
                          >
                            <title>Arrastar até outra atividade para criar dependência</title>
                          </circle>
                        </>
                      )}
                    </g>
                  )
                })}
              </g>

              {/* Pontos que desfazem a dependência (acima das barras, para receber o clique) */}
              <g>
                {readonly
                  ? null
                  : links.map((link) => {
                  const from = boxById.get(link.source)
                  if (!from) return null
                  const x1 = from.x + from.width
                  const y1 = from.y + from.height / 2
                  return (
                    <g key={'handle-' + link.id} className="cg-link-group">
                      {/* Área de clique maior que o ponto visível */}
                      <circle
                        cx={x1}
                        cy={y1}
                        r={12}
                        className="cg-link-hit"
                        onClick={() => props.onDeleteLink(link.id)}
                      >
                        <title>Excluir dependência</title>
                      </circle>
                      <circle cx={x1} cy={y1} r={3.5} fill={from.row.color} className="cg-link-handle">
                        <title>Excluir dependência</title>
                      </circle>
                    </g>
                  )
                })}
              </g>

              {/* Ligação em criação */}
              {drag && drag.mode === 'link' ? (
                <line
                  x1={drag.pointerX}
                  y1={drag.pointerY}
                  x2={drag.pointerX + 16}
                  y2={drag.pointerY}
                  className="cg-elbow"
                  stroke="#eaf1f8"
                />
              ) : null}
            </svg>
          </div>
        </div>
      </div>
    </div>
  )
}

/** Pixels por dia na escala (usado para converter o arraste em dias). */
function pixelsPerDay(scale: TimelineScale): number {
  const month = scale.months[0]
  if (!month) return 1
  return month.width / month.days
}
