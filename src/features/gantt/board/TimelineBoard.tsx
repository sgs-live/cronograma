import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, ChevronRight, FoldVertical, UnfoldVertical } from 'lucide-react'
import {
  Tooltip,
  TooltipPopup,
  TooltipPortal,
  TooltipPositioner,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { PENDING_BAR_OPACITY, withAlpha } from '@/domain/colors'
import { formatDayMonthBR, todayISO } from '@/lib/dates'
import {
  type TimelineRow,
  type TimelineScale,
  TIMELINE_RIGHT_PADDING,
  buildTimelineScale,
  dayIndex,
  dateFromDayIndex,
  findLinkTarget,
  fitTimelineRows,
  softTintColor,
  xOfDate,
  xOfEnd,
} from '@/domain/timeline'

export interface TimelineBoardProps {
  rows: TimelineRow[]
  selectedIds: string[]
  collapsedIds: ReadonlySet<string>
  readonly: boolean
  /** Dependências a desenhar (id da predecessora e da sucessora). */
  links: { id: string; source: string; target: string }[]
  /**
   * Exibe os pontos de dependência sobre as barras: o círculo branco que
   * origina o elo (arrastado até outra barra) e o ponto que o desfaz. Fora
   * desse modo o quadro mostra apenas as barras e os elos já existentes.
   */
  showLinkHandles: boolean
  onSelect: (id: string) => void
  /** Desmarca a atividade selecionada (clique no vazio do quadro). */
  onClearSelection: () => void
  /** Fecha (ou abre) todas as subtarefas de uma vez. */
  onSetAllCollapsed: (collapsed: boolean) => void
  /**
   * Linhas horizontais: a linha que atravessa a faixa de cada atividade.
   * Desligadas, sobram apenas a linha branca da atividade selecionada.
   */
  showRowLines: boolean
  /** Linhas verticais: os separadores de mes da linha do tempo. */
  showColumnLines: boolean
  /** Divisorias das semanas: valem apenas com as linhas verticais ligadas. */
  showWeekLines: boolean
  /** Linha do dia atual: a marca tracejada que atravessa o grafico. */
  showTodayLine: boolean
  onToggleCollapse: (id: string) => void
  /** Move a atividade no tempo. */
  onMove: (id: string, start: string, end: string) => void
  /** Redimensiona o período da atividade. */
  onResize: (id: string, start: string, end: string) => void
  /** Cria uma dependência entre duas atividades. */
  onCreateLink: (sourceId: string, targetId: string) => void
  onDeleteLink: (id: string) => void
  /** Abre a folha de caderno da atividade (dois cliques no chip ou no nome). */
  onOpenDetails: (id: string) => void
}

const MONTH_HEADER_HEIGHT = 30
const WEEK_HEADER_HEIGHT = 26
const HEADER_HEIGHT = MONTH_HEADER_HEIGHT + WEEK_HEADER_HEIGHT
const TASK_BAR_HEIGHT = 16
const SUBTASK_BAR_HEIGHT = 9
const HANDLE_WIDTH = 8
/**
 * Largura mínima da área de clique do chip. Uma tarefa de um dia tem um chip
 * de poucos pixels: sem uma área maior, clicar nela é quase impossível.
 */
const MIN_HIT_WIDTH = 18

/* Linhas-guia de data mostradas durante o arraste da barra. */
/** Largura da coluna de atividades (espelha o grid do quadro). */
const SIDE_COLUMN_WIDTH = 288
/** Tempo de segurada antes de as linhas-guia aparecerem. */
const HOLD_DELAY_MS = 200
/** Deslocamento que já caracteriza um arraste. */
const DRAG_THRESHOLD_PX = 4
/**
 * Janela de tempo que separa dois cliques consecutivos de um duplo clique.
 * Dentro dela, o segundo clique abre o editor; fora dela, desmarca a linha.
 */
const DOUBLE_CLICK_MS = 500
/**
 * Largura reservada para a barra de rolagem vertical do grafico. Ela fica
 * sempre reservada (`scrollbar-gutter`), para que a largura medida nao
 * dependa da presenca da barra.
 */
const SCROLLBAR_WIDTH = 10
/**
 * Titulo da coluna de atividades: o mesmo em todos os cronogramas.
 */
const SIDE_HEAD_LABEL = 'Tarefas/Subtarefas'
/** Tamanho da etiqueta de data. */
const GUIDE_LABEL_WIDTH = 44
const GUIDE_LABEL_HEIGHT = 20
/** Faixa das semanas onde a etiqueta fica. */
const GUIDE_LABEL_TOP = MONTH_HEADER_HEIGHT + (WEEK_HEADER_HEIGHT - GUIDE_LABEL_HEIGHT) / 2
/** Topo da linha tracejada: logo abaixo da etiqueta. */
const GUIDE_LINE_TOP = GUIDE_LABEL_TOP + GUIDE_LABEL_HEIGHT

type DragMode = 'move' | 'resize-start' | 'resize-end' | 'link'

interface DragState {
  mode: DragMode
  taskId: string
  /** A atividade ja estava selecionada quando o clique comecou. */
  wasSelected: boolean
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
  const { rows, selectedIds, collapsedIds, readonly, links, onOpenDetails, onMove } = props
  const [drag, setDrag] = useState<DragState | null>(null)
  const dragRef = useRef<DragState | null>(null)
  const canvasRef = useRef<SVGSVGElement | null>(null)
  // Contêiner de rolagem da linha do tempo (horizontal e vertical).
  const timelineRef = useRef<HTMLDivElement | null>(null)
  // O quadro, que nao depende do conteudo: e dele que vem a largura medida.
  const innerRef = useRef<HTMLDivElement | null>(null)
  const sideRef = useRef<HTMLDivElement | null>(null)
  // Contêiner de rolagem da coluna de atividades (vertical, barra à esquerda).
  const sideScrollRef = useRef<HTMLDivElement | null>(null)
  const [viewport, setViewport] = useState({ width: 0, height: 0 })
  // Verdadeiro quando o chip e segurado (e nao apenas clicado).
  const holdTimerRef = useRef<number | null>(null)
  // Marca que o chip foi segurado (e nao apenas clicado).
  const holdRef = useRef(false)
  // Linhas-guia de data visíveis enquanto a barra é arrastada.
  const [guidesVisible, setGuidesVisible] = useState(false)
  // Rolagem do quadro: as linhas-guia acompanham o conteúdo visível.
  const [scrollPos, setScrollPos] = useState({ left: 0, top: 0 })
  const guidesVisibleRef = useRef(false)

  const selected = useMemo(() => new Set(selectedIds), [selectedIds])

  // Tarefas que têm subtarefas e quantas delas estão fechadas: os botões
  // do cabeçalho só ficam ativos quando há o que expandir ou fechar.
  const collapsibleIds = useMemo(
    () => rows.filter((row) => row.kind === 'task' && row.hasChildren).map((row) => row.id),
    [rows],
  )
  const collapsedCount = useMemo(
    () => collapsibleIds.filter((id) => collapsedIds.has(id)).length,
    [collapsibleIds, collapsedIds],
  )
  const canExpandAll = collapsedCount > 0
  const canCollapseAll = collapsedCount < collapsibleIds.length
  // Ultimo clique em uma atividade: distingue o segundo clique do duplo.
  const lastClickRef = useRef<{ id: string; at: number } | null>(null)

  /**
   * Registra um clique na atividade e diz se ele repete o clique anterior na
   * mesma atividade dentro da janela de duplo clique.
   */
  const noteClick = useCallback((id: string): boolean => {
    const now = Date.now()
    const last = lastClickRef.current
    lastClickRef.current = { id, at: now }
    return Boolean(last && last.id === id && now - last.at <= DOUBLE_CLICK_MS)
  }, [])

  /**
   * Alinha o grafico com a coluna de atividades: as duas usam a mesma
   * disposicao de linhas, entao igualar as posicoes de rolagem coloca a
   * atividade escolhida na mesma altura dos dois lados.
   */
  const alignChartToColumn = useCallback(() => {
    const side = sideScrollRef.current
    const timeline = timelineRef.current
    if (!side || !timeline) return
    if (Math.abs(timeline.scrollTop - side.scrollTop) > 1) timeline.scrollTop = side.scrollTop
  }, [])

  /**
   * Alinha a coluna de atividades com o grafico: as duas usam a mesma
   * disposicao de linhas, entao igualar as posicoes de rolagem coloca a
   * atividade do chip na mesma altura do nome, do lado esquerdo.
   */
  const alignColumnToChart = useCallback(() => {
    const side = sideScrollRef.current
    const timeline = timelineRef.current
    if (!side || !timeline) return
    if (Math.abs(side.scrollTop - timeline.scrollTop) > 1) side.scrollTop = timeline.scrollTop
  }, [])

  /**
   * Clique na lista de atividades: seleciona a linha ou, quando a mesma
   * atividade ja esta selecionada e o clique nao forma um duplo clique,
   * desmarca.
   */
  const selectFromList = useCallback(
    (id: string) => {
      // O grafico e alinhado com a coluna no momento do clique: a atividade
      // escolhida passa a ficar na mesma altura dos dois lados.
      alignChartToColumn()
      const repeated = noteClick(id)
      if (!repeated && selected.has(id)) {
        props.onClearSelection()
        return
      }
      props.onSelect(id)
    },
    [alignChartToColumn, noteClick, props, selected],
  )

  // Espelho do estado das linhas-guia para o handler de rolagem.
  useEffect(() => {
    guidesVisibleRef.current = guidesVisible
  }, [guidesVisible])

  // Mede a área disponível: o quadro ocupa todo o espaço da tela e o que
  // sobra vira rolagem (horizontal nos meses, vertical nas linhas).
  useEffect(() => {
    const inner = innerRef.current
    const timeline = timelineRef.current
    if (!inner || !timeline) return
    const measure = () => {
      /**
       * A largura vem do quadro (e não do conteúdo): medir a área disponível
       * e, ao mesmo tempo, deixar o conteúdo definir a largura cria um laço
       * de medição — a barra vertical do gráfico muda a largura medida, que
       * muda o conteúdo, que muda a barra (a "sanfona").
       */
      const next = {
        width: inner.clientWidth - (sideRef.current?.offsetWidth ?? 0) - SCROLLBAR_WIDTH,
        height: timeline.clientHeight,
      }
      setViewport((prev) =>
        prev.width === next.width && prev.height === next.height ? prev : next,
      )
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(inner)
    observer.observe(timeline)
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
    () => buildTimelineScale(fittedRows, Math.max(0, viewport.width - 2)),
    [fittedRows, viewport.width],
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

  /**
   * Linhas-guia de data: saem do inicio e do fim da barra arrastada ate o
   * cabecalho, cada uma com a data da extremidade. As datas vem do periodo
   * efetivo da linha, ou seja, exatamente o que sera gravado.
   */
  const guides = useMemo(() => {
    if (!guidesVisible || !drag || drag.mode !== 'move') return null
    const box = boxById.get(drag.taskId)
    if (!box || !box.row.start || !box.row.end) return null
    const startX = SIDE_COLUMN_WIDTH + box.x - scrollPos.left
    const endX = SIDE_COLUMN_WIDTH + box.x + box.width - scrollPos.left
    const barY = HEADER_HEIGHT + box.y + box.height / 2 - scrollPos.top
    // Etiquetas que colidem vao para lados opostos, sem mover as linhas.
    const distance = Math.abs(endX - startX)
    const gap = GUIDE_LABEL_WIDTH + 6
    const push = distance < gap ? (gap - distance) / 2 : 0
    return {
      startX,
      endX,
      barY,
      startLabelX: startX - push,
      endLabelX: endX + push,
      startLabel: formatDayMonthBR(box.row.start),
      endLabel: formatDayMonthBR(box.row.end),
      tint: softTintColor(box.row.groupColor),
    }
  }, [boxById, drag, guidesVisible, scrollPos])

  // Respiro à direita: o desenho do gráfico termina antes da borda, para que a
  // barra e o ponto de dependência não fiquem cortados.
  const contentWidth = scale.width + TIMELINE_RIGHT_PADDING

  const pointerPosition = useCallback((event: PointerEvent | React.PointerEvent): { x: number; y: number } => {
    const svg = canvasRef.current
    if (!svg) return { x: 0, y: 0 }
    const rect = svg.getBoundingClientRect()
    return { x: event.clientX - rect.left, y: event.clientY - rect.top }
  }, [])

  /** Mantem a posicao de rolagem do grafico em dia (usada pelas linhas-guia). */
  const syncScroll = useCallback(() => {
    const element = timelineRef.current
    if (!element) return
    setScrollPos({ left: element.scrollLeft, top: element.scrollTop })
  }, [])

  /**
   * Segurar o chip mostra as linhas-guia de data. Um clique rapido nao
   * segura o bastante e mantem o comportamento de sempre.
   */
  const startHold = useCallback(() => {
    if (holdTimerRef.current !== null) return
    holdTimerRef.current = window.setTimeout(() => {
      holdTimerRef.current = null
      holdRef.current = true
      setGuidesVisible(true)
      syncScroll()
    }, HOLD_DELAY_MS)
  }, [syncScroll])

  const clearHold = useCallback(() => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current)
      holdTimerRef.current = null
    }
    holdRef.current = false
  }, [])

  const beginDrag = useCallback(
    (mode: DragMode, box: RowBox, event: React.PointerEvent, wasSelected = false) => {
      if (readonly || !box.row.start || !box.row.end) return
      const position = pointerPosition(event)
      const state: DragState = {
        mode,
        taskId: box.id,
        wasSelected,
        originX: position.x,
        originY: position.y,
        start: box.row.start,
        end: box.row.end,
        pointerX: position.x,
        pointerY: position.y,
      }
      dragRef.current = state
      setDrag(state)
      // Segurar o chip mostra as linhas-guia de data.
      if (mode === 'move') startHold()
      event.preventDefault()
    },
    [pointerPosition, readonly, startHold],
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

      // Mover além do limite já é um arraste: as linhas-guia aparecem.
      if (state.mode === 'move') {
        const movedX = Math.abs(position.x - state.originX)
        const movedY = Math.abs(position.y - state.originY)
        if (movedX > DRAG_THRESHOLD_PX || movedY > DRAG_THRESHOLD_PX) {
          holdRef.current = true
          setGuidesVisible(true)
          syncScroll()
        }
      }

      if (state.mode === 'move') {
        props.onMove(state.taskId, dateFromDayIndex(dayIndex(state.start) + days), dateFromDayIndex(dayIndex(state.end) + days))
      } else if (state.mode === 'resize-start') {
        props.onResize(state.taskId, dateFromDayIndex(dayIndex(state.start) + days), state.end)
      } else if (state.mode === 'resize-end') {
        props.onResize(state.taskId, state.start, dateFromDayIndex(dayIndex(state.end) + days))
      }
    },
    [pointerPosition, props, scale, syncScroll],
  )

  const handlePointerUp = useCallback(
    (event: PointerEvent) => {
      const state = dragRef.current
      // Segurar o chip (para mudar a data) nao deve abrir o modal ao soltar.
      const wasHeld = holdRef.current
      dragRef.current = null
      setDrag(null)
      setGuidesVisible(false)
      clearHold()
      if (!state) return

      // Clique no chip (sem segurar e sem arrasto): abre os detalhes.
      if (state.mode === 'move') {
        const movedX = Math.abs(state.pointerX - state.originX)
        const movedY = Math.abs(state.pointerY - state.originY)
        if (!wasHeld && movedX < 4 && movedY < 4) {
          // O clique no chip alinha a coluna de atividades com o chip,
          // para que o nome da atividade fique na mesma altura.
          alignColumnToChart()
          // Um segundo clique na mesma atividade, fora do duplo clique,
          // desmarca a linha; dois cliques seguidos abrem a folha de
          // caderno e mantem a selecao.
          const repeated = noteClick(state.taskId)
          if (!repeated && state.wasSelected) {
            props.onClearSelection()
            return
          }
        }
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
    [alignColumnToChart, boxes, clearHold, noteClick, pointerPosition, props],
  )

  /**
   * Cancela o arraste: a atividade volta a posicao original, sem gravar.
   * Usado pelo Esc e pela cancelacao do ponteiro.
   */
  const cancelDrag = useCallback(() => {
    const state = dragRef.current
    dragRef.current = null
    setDrag(null)
    setGuidesVisible(false)
    clearHold()
    if (state && state.mode === 'move') {
      // Desfaz o deslocamento: as datas voltam as do inicio do arraste.
      onMove(state.taskId, state.start, state.end)
    }
  }, [clearHold, onMove])

  // Soltar o ponteiro fora do grafico encerra o arraste; Esc e a
  // cancelacao do ponteiro devolvem a atividade a posicao original.
  useEffect(() => {
    if (!drag) return
    const stop = () => {
      dragRef.current = null
      setDrag(null)
      setGuidesVisible(false)
      clearHold()
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      cancelDrag()
    }
    window.addEventListener('pointerup', stop)
    window.addEventListener('pointercancel', cancelDrag)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('pointerup', stop)
      window.removeEventListener('pointercancel', cancelDrag)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [cancelDrag, clearHold, drag])

  // Descarta os temporizadores ao sair da tela.
  useEffect(
    () => () => {
      clearHold()
    },
    [clearHold],
  )

  const todayX = useMemo(() => {
    const today = todayISO()
    const month = scale.months.find((item) => item.startISO <= today && today <= item.endISO)
    if (!month) return null
    return xOfDate(scale, today)
  }, [scale])

  return (
    <div className="cg-board">
      <div className="cg-board-inner" ref={innerRef}>
          {/* Coluna de atividades */}
          <div
            className="cg-board-side"
            ref={sideRef}
            onClick={(event) => {
              // O espaço vazio da coluna de atividades também desmarca.
              if (event.target === event.currentTarget) props.onClearSelection()
            }}
          >
            <div className="cg-board-side-head">
              <span className="cg-board-side-head-title">{SIDE_HEAD_LABEL}</span>
              <div className="cg-board-side-head-actions">
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <button
                        type="button"
                        className="cg-board-head-btn"
                        aria-label="Expandir todas as subtarefas"
                        disabled={!canExpandAll}
                        onClick={() => props.onSetAllCollapsed(false)}
                      />
                    }
                  >
                    <UnfoldVertical aria-hidden="true" />
                  </TooltipTrigger>
                  <TooltipPortal>
                    <TooltipPositioner side="bottom" sideOffset={6}>
                      <TooltipPopup>Expandir todas as subtarefas</TooltipPopup>
                    </TooltipPositioner>
                  </TooltipPortal>
                </Tooltip>
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <button
                        type="button"
                        className="cg-board-head-btn"
                        aria-label="Fechar todas as subtarefas"
                        disabled={!canCollapseAll}
                        onClick={() => props.onSetAllCollapsed(true)}
                      />
                    }
                  >
                    <FoldVertical aria-hidden="true" />
                  </TooltipTrigger>
                  <TooltipPortal>
                    <TooltipPositioner side="bottom" sideOffset={6}>
                      <TooltipPopup>Fechar todas as subtarefas</TooltipPopup>
                    </TooltipPositioner>
                  </TooltipPortal>
                </Tooltip>
              </div>
            </div>
            <TooltipProvider delay={300}>
              <div
                className="cg-board-side-rows"
                ref={sideScrollRef}
                onClick={(event) => {
                  // O espaço vazio abaixo das linhas também desmarca.
                  if (event.target === event.currentTarget) props.onClearSelection()
                }}
              >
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
                      onClick={() => {
                        // Um clique seleciona a linha; um segundo clique, fora
                        // do duplo clique, desmarca.
                        selectFromList(row.id)
                      }}
                      onDoubleClick={() => {
                        // Dois cliques abrem o modal da folha de caderno.
                        onOpenDetails(row.id)
                      }}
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
                      <span className="cg-board-row-name">
                        <Tooltip>
                          <TooltipTrigger
                            type="button"
                            className="cg-board-row-name-btn"
                            onClick={(event) => {
                              // Um clique na linha apenas seleciona a atividade.
                              event.stopPropagation()
                              selectFromList(row.id)
                            }}
                            onKeyDown={(event) => {
                              // Pelo teclado, o nome abre a folha de caderno.
                              if (event.key !== 'Enter') return
                              event.preventDefault()
                              onOpenDetails(row.id)
                            }}
                          >
                            {row.title}
                          </TooltipTrigger>
                          <TooltipPortal>
                            <TooltipPositioner side="right" sideOffset={8}>
                              <TooltipPopup>{row.title}</TooltipPopup>
                            </TooltipPositioner>
                          </TooltipPortal>
                        </Tooltip>
                      </span>
                    </div>
                  )
                })}
              </div>
            </TooltipProvider>
          </div>

          {/* Linha do tempo */}
          <div
            className="cg-board-timeline"
            ref={timelineRef}
            onScroll={() => {
              // As linhas-guia precisam da rolagem para acompanhar o conteudo.
              if (!guidesVisibleRef.current) return
              syncScroll()
            }}
          >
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
              onPointerDown={(event) => {
                // Clique no vazio do gráfico desmarca a atividade selecionada.
                // Só as peças da atividade (barra, rótulo e pontos de elo)
                // preservam a seleção.
                const target = event.target as Element | null
                const onActivity = target?.closest?.('.cg-bar-group, .cg-link-group')
                if (onActivity) return
                props.onClearSelection()
              }}
              onPointerMove={(event) => {
                if (dragRef.current) handlePointerMove(event.nativeEvent)
              }}
              onPointerUp={(event) => {
                if (dragRef.current) handlePointerUp(event.nativeEvent)
              }}
            >
              {/* Grade vertical: os separadores de mes e as divisorias das
                  semanas. A linha do dia de hoje permanece sempre. */}
              <g>
                {props.showColumnLines
                  ? scale.months.map((month) => (
                      <line
                        key={month.key}
                        x1={month.x}
                        y1={0}
                        x2={month.x}
                        y2={totalHeight}
                        className="cg-grid-line"
                      />
                    ))
                  : null}
                {props.showColumnLines && props.showWeekLines
                  ? scale.months.map((month) =>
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
                    )
                  : null}
                {props.showTodayLine && todayX !== null ? (
                  <line x1={todayX} y1={0} x2={todayX} y2={totalHeight} className="cg-today-line" />
                ) : null}
              </g>

              {/* Linha de cada linha: atravessa a faixa inteira (tarefa e subtarefa) */}
              {boxes.map((box) => {
                const y = box.y + box.height / 2
                if (!selected.has(box.id)) {
                  // Sem as linhas horizontais, as linhas das tarefas e das
                  // subtarefas somem tambem.
                  if (!props.showRowLines) return null
                  return (
                    <line
                      key={'line-' + box.id}
                      x1={0}
                      y1={y}
                      x2={scale.width}
                      y2={y}
                      className="cg-row-line"
                    />
                  )
                }
                // A linha branca é interrompida no chip: a barra é translúcida
                // e a linha atravessando o meio dela pareceria cortá-la.
                const hasBar = Boolean(box.row.start && box.row.end)
                const barLeft = hasBar ? Math.max(0, box.x) : 0
                const barRight = hasBar
                  ? Math.min(scale.width, box.x + Math.max(box.width, 3))
                  : scale.width
                return (
                  <g key={'line-' + box.id}>
                    <line x1={0} y1={y} x2={barLeft} y2={y} className="cg-row-line cg-row-line-selected" />
                    {barRight < scale.width ? (
                      <line
                        x1={barRight}
                        y1={y}
                        x2={scale.width}
                        y2={y}
                        className="cg-row-line cg-row-line-selected"
                      />
                    ) : null}
                  </g>
                )
              })}



              {/* Elos de dependência entre subtarefas (desenhados sob as barras) */}
              <g>
                {links.map((link) => {
                  const from = boxById.get(link.source)
                  const to = boxById.get(link.target)
                  if (!from || !to) return null
                  return (
                    <path
                      key={link.id}
                      d={dependencyPath(from, to)}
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
                  // O desenho do chip e a sua area de clique: a area e maior
                  // (e transparente), para que uma tarefa de um dia continue
                  // facil de acertar. Nos chips curtos, os punhos de
                  // redimensionamento encolhem para nao cobri-la.
                  const barWidth = Math.max(box.width, 3)
                  const hitWidth = Math.max(barWidth, MIN_HIT_WIDTH)
                  const hitX = Math.max(0, box.x + barWidth / 2 - hitWidth / 2)
                  const handleWidth = Math.min(HANDLE_WIDTH, Math.max(3, barWidth / 3))
                  // Barra sendo segurada para o arraste.
                  const isGrabbing = drag?.mode === 'move' && drag.taskId === row.id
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
                        width={barWidth}
                        height={barHeight}
                        rx={barHeight / 2}
                        className={
                          'cg-bar' +
                          (isSelected ? ' cg-bar-selected' : '') +
                          (isGrabbing ? ' cg-bar-grabbing' : '')
                        }
                        fill={withAlpha(row.color, PENDING_BAR_OPACITY)}
                      />
                      {/* Área de clique do chip: maior que o desenho. */}
                      <rect
                        x={hitX}
                        y={barY}
                        width={hitWidth}
                        height={barHeight}
                        className="cg-bar-hit"
                        onPointerDown={(event) => {
                          const wasSelected = selected.has(row.id)
                          props.onSelect(row.id)
                          beginDrag('move', box, event, wasSelected)
                        }}
                        onDoubleClick={() => {
                          // Dois cliques seguidos abrem a folha de caderno.
                          props.onOpenDetails(row.id)
                        }}
                      >
                        {/* Nome completo da atividade (dica nativa do chip). */}
                        <title>{row.title}</title>
                      </rect>
                      {/* Marcas de arraste nas pontas da barra ativa. */}
                      {isGrabbing ? (
                        <>
                          <rect
                            x={box.x + 1}
                            y={centerY - barHeight / 2 - 3}
                            width={2}
                            height={barHeight + 6}
                            rx={1}
                            fill="#f2f6fb"
                            pointerEvents="none"
                          />
                          <rect
                            x={box.x + box.width - 3}
                            y={centerY - barHeight / 2 - 3}
                            width={2}
                            height={barHeight + 6}
                            rx={1}
                            fill="#f2f6fb"
                            pointerEvents="none"
                          />
                        </>
                      ) : null}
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
                                x={box.x - handleWidth / 2}
                                y={barY}
                                width={handleWidth}
                                height={barHeight}
                                className="cg-bar-handle"
                                onPointerDown={(event) => {
                                  props.onSelect(row.id)
                                  beginDrag('resize-start', box, event)
                                }}
                              />
                              <rect
                                x={box.x + barWidth - handleWidth / 2}
                                y={barY}
                                width={handleWidth}
                                height={barHeight}
                                className="cg-bar-handle"
                                onPointerDown={(event) => {
                                  props.onSelect(row.id)
                                  beginDrag('resize-end', box, event)
                                }}
                              />
                            </>
                          ) : null}
                          {/* O círculo que origina o elo só aparece quando os pontos
                              de dependência estão solicitados. */}
                          {props.showLinkHandles ? (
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
                                  wasSelected: false,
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
                          ) : null}
                        </>
                      )}
                    </g>
                  )
                })}
              </g>

              {/* Pontos que desfazem a dependência (acima das barras, para receber o clique) */}
              <g>
                {readonly || !props.showLinkHandles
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
      {guides ? (
        <div
          className="cg-drag-guides"
          style={{ '--cg-guide-color': guides.tint } as React.CSSProperties}
          aria-hidden="true"
        >
          <span
            className="cg-guide-line"
            style={{ left: guides.startX, top: GUIDE_LINE_TOP, height: Math.max(0, guides.barY - GUIDE_LINE_TOP) }}
          />
          <span
            className="cg-guide-line"
            style={{ left: guides.endX, top: GUIDE_LINE_TOP, height: Math.max(0, guides.barY - GUIDE_LINE_TOP) }}
          />
          <span
            className="cg-guide-label"
            style={{
              left: guides.startLabelX - GUIDE_LABEL_WIDTH / 2,
              top: GUIDE_LABEL_TOP,
              background: guides.tint,
            }}
          >
            {guides.startLabel}
          </span>
          <span
            className="cg-guide-label"
            style={{
              left: guides.endLabelX - GUIDE_LABEL_WIDTH / 2,
              top: GUIDE_LABEL_TOP,
              background: guides.tint,
            }}
          >
            {guides.endLabel}
          </span>
        </div>
      ) : null}
    </div>
  )
}

/** Folga horizontal dos cotovelos que ligam as barras. */
const LINK_ELBOW_GAP = 12
/** Distancia minima entre a ponte da ligacao e as barras vizinhas. */
const LINK_WRAP_CLEARANCE = 3

/** Altura da barra de uma linha (tarefa ou subtarefa). */
function barHeightOf(box: RowBox): number {
  return box.row.kind === 'task' ? TASK_BAR_HEIGHT : SUBTASK_BAR_HEIGHT
}

/**
 * Traçado do elo de dependência entre duas barras.
 *
 * Normally a linha sai do fim da barra anterior, desce e entra no começo
 * da seguinte. Quando a atividade seguinte começa antes (ou colada) no fim
 * da anterior, esse traçado voltaria para a esquerda por dentro do chip.
 * Nesse caso a linha contorna a barra: sai para a direita, curva na altura
 * média entre os dois chips e entra pela lateral do seguinte, sem
 * atravessar nenhuma das barras.
 */
function dependencyPath(from: RowBox, to: RowBox): string {
  const x1 = from.x + from.width
  const y1 = from.y + from.height / 2
  const x2 = to.x
  const y2 = to.y + to.height / 2
  const turnX = x1 + LINK_ELBOW_GAP
  // O chip seguinte começa colado no fim do anterior (ou antes dele).
  const wraps = x2 < turnX && y2 !== y1
  if (wraps) {
    // A curva acontece na altura média entre os dois chips.
    let mid = (y1 + y2) / 2
    // ...mas nunca sobre uma das barras: fica no vão entre as duas.
    const below = y2 > y1
    const gapTop = below ? y1 + barHeightOf(from) / 2 : y2 + barHeightOf(to) / 2
    const gapBottom = below ? y2 - barHeightOf(to) / 2 : y1 - barHeightOf(from) / 2
    if (gapBottom > gapTop + LINK_WRAP_CLEARANCE * 2) {
      mid = Math.min(Math.max(mid, gapTop + LINK_WRAP_CLEARANCE), gapBottom - LINK_WRAP_CLEARANCE)
    }
    return `M ${x1} ${y1} H ${turnX} V ${mid} H ${x2} V ${y2}`
  }
  const elbow = Math.max(turnX, x2 - LINK_ELBOW_GAP)
  return `M ${x1} ${y1} H ${elbow} V ${y2} H ${x2}`
}

/** Pixels por dia na escala (usado para converter o arraste em dias). */
function pixelsPerDay(scale: TimelineScale): number {
  const month = scale.months[0]
  if (!month) return 1
  return month.width / month.days
}
