import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, ChevronLeft, ChevronRight, FoldVertical, UnfoldVertical } from 'lucide-react'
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
  type DependencyLinkView,
  type DependencyPath,
  type DependencyRouteRequest,
  type DependencyView,
  type TimelineLevel,
  type TimelineRow,
  type TimelineScale,
  type TimelineSlot,
  type TimelineWindow,
  TIMELINE_RIGHT_PADDING,
  buildTimelineScale,
  buildTimelineSlots,
  cameraBetween,
  routeDependencyPaths,
  dayIndex,
  dateFromDayIndex,
  fitTimelineRows,
  rowsInWindow,
  softTintColor,
  timelineCamera,
  weekWindowForColumn,
  xInCamera,
  xInCameraRaw,
} from '@/domain/timeline'
import type { ChainRole } from '@/domain/dependencies'
import {
  DEPENDENCY_AFTER_COLOR,
  DEPENDENCY_BEFORE_COLOR,
  DEPENDENCY_NEUTRAL_COLOR,
  SELECTED_NODE_COLOR,
} from '@/domain/colors'

/**
 * Largura estimada de um texto: o SVG nao mede texto, e o desenho precisa do
 * tamanho da etiqueta antes de desenha-la. A estimativa e por caractere
 * (maiusculas e numeros sao mais largos que as minusculas).
 */
function estimateTextWidth(text: string, fontSize: number): number {
  let width = 0
  for (const char of text) {
    if (char === ' ') width += fontSize * 0.3
    else if (char >= 'A' && char <= 'Z') width += fontSize * 0.66
    else if (char >= '0' && char <= '9') width += fontSize * 0.56
    else width += fontSize * 0.52
  }
  return width
}

interface SectorChipsProps {
  /** Nomes dos setores (um por etiqueta). */
  labels: string[]
  /** Cor da atividade: as etiquetas seguem a cor da barra. */
  color: string
  /** Centro horizontal do grupo de etiquetas. */
  centerX: number
  /** Base do grupo (as etiquetas ficam logo acima da barra). */
  bottom: number
  /** Teto do grupo (topo da linha): as etiquetas nunca passam daqui. */
  top: number
  /** Borda esquerda da area visivel da linha do tempo. */
  minX: number
  /** Borda direita da area visivel da linha do tempo. */
  maxX: number
}

/**
 * Etiquetas dos setores sobre a barra da tarefa.
 *
 * Sao discretas (fundo e contorno na cor da atividade, em tom apagado) e
 * ficam centralizadas sobre o chip da tarefa, em vez de encostadas na
 * ponta dele.
 */
function SectorChips({ labels, color, centerX, bottom, top, minX, maxX }: SectorChipsProps) {
  const fontSize = 10
  const chipHeight = 15
  const padding = 6
  const gap = 4
  const items = labels.map((name) => ({
    name,
    width: Math.max(20, estimateTextWidth(name, fontSize) + padding * 2),
  }))
  const total =
    items.reduce((sum, item) => sum + item.width, 0) + gap * Math.max(0, items.length - 1)
  const y = Math.max(top, bottom - chipHeight)
  // As etiquetas ficam sobre a parte visivel da barra: quando a barra sai da
  // tela (a linha do tempo rola na horizontal), o grupo entra pela borda
  // visivel em vez de sumir fora dela.
  const margin = 4
  let startX = centerX - total / 2
  if (total <= maxX - minX) {
    if (startX + total > maxX - margin) startX = maxX - margin - total
    if (startX < minX + margin) startX = minX + margin
  } else {
    startX = minX + margin
  }
  // As posicoes sao calculadas antes do desenho (o grupo e centrado no chip).
  const placed = items.map((item, index) => ({
    ...item,
    left: startX + items.slice(0, index).reduce((sum, other) => sum + other.width + gap, 0),
  }))

  return (
    <g className="cg-bar-sectors">
      {placed.map((item) => (
        <g key={item.name}>
          <rect
            x={item.left}
            y={y}
            width={item.width}
            height={chipHeight}
            rx={chipHeight / 2}
            fill={withAlpha(color, 0.22)}
            stroke={withAlpha(color, 0.6)}
            strokeWidth={1}
          />
          <text
            x={item.left + item.width / 2}
            y={y + chipHeight / 2 + 3.5}
            textAnchor="middle"
            className="cg-bar-sector-text"
          >
            {item.name}
          </text>
        </g>
      ))}
    </g>
  )
}

export interface TimelineBoardProps {
  rows: TimelineRow[]
  selectedIds: string[]
  collapsedIds: ReadonlySet<string>
  readonly: boolean
  /** Visão das dependências: vínculos, papéis na cadeia e conflitos. */
  dependencyView: DependencyView
  /** Número de cada atividade real (os agrupamentos não têm número). */
  activityNumbers: Map<string, number>
  /** Exibe as linhas de dependência no quadro. */
  showDependencies: boolean
  /** Exibe todas as linhas de dependência, e não só a cadeia selecionada. */
  showAllDependencies: boolean
  onSelect: (id: string) => void
  /** Desmarca a atividade selecionada (clique no vazio do quadro). */
  onClearSelection: () => void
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
  /** Expande todas as atividades (botão no cabeçalho da coluna). */
  onExpandAll?: () => void
  /** Recolhe todas as atividades (botão no cabeçalho da coluna). */
  onCollapseAll?: () => void
  /** Há o que expandir? */
  canExpandAll?: boolean
  /** Há o que recolher? */
  canCollapseAll?: boolean
  /** Move a atividade no tempo. */
  onMove: (id: string, start: string, end: string) => void
  /** Redimensiona o período da atividade. */
  onResize: (id: string, start: string, end: string) => void
  /**
   * Move uma das pontas do período (o início ou o fim), sem mexer na
   * outra. É o que as etiquetas de data do quadro armado fazem.
   */
  onAdjustEdge: (id: string, edge: 'start' | 'end', date: string) => void
  /** Abre a folha de caderno da atividade (dois cliques no chip ou no nome). */
  onOpenDetails: (id: string) => void
  /** Título da coluna de atividades (na composição: "Cronogramas/Atividades"). */
  sideHeadLabel?: string
  /**
   * Coluna "Após" (as predecessoras de cada linha). Na composição ela não é
   * necessária: a comparação entre cronogramas não depende dela.
   */
  showAfterColumn?: boolean
  /**
   * As linhas que são agrupamentos (na composição, os cronogramas).
   *
   * Um agrupamento aberto não desenha o seu chip: quem fala são as atividades
   * dele. A linha passa a ser uma divisória, e o nome do agrupamento ganha
   * a cor e a fonte de seção, para separar um cronograma do outro.
   */
  groupIds?: ReadonlySet<string>
  /**
   * Avisa a mudança de nível da visualização (a linha do tempo, um mês, uma
   * semana).
   *
   * A página usa o aviso para ligar sozinha as divisórias das semanas ao
   * entrar no mês ou na semana — elas ajudam a ler as duas, e o botão
   * continua valendo para quem quiser desligá-las.
   */
  onLevelChange?: (level: TimelineLevel) => void
}

const MONTH_HEADER_HEIGHT = 30
const WEEK_HEADER_HEIGHT = 26
const HEADER_HEIGHT = MONTH_HEADER_HEIGHT + WEEK_HEADER_HEIGHT
const TASK_BAR_HEIGHT = 16
const SUBTASK_BAR_HEIGHT = 9
/**
 * Abaixo desta largura a barra vira uma contagem (uma tarefa de um ou dois
 * dias). Nessa escala o nó se perde na linha de dependência que passa atrás:
 * o anel na cor do fundo corta a linha e devolve ao nó a leitura de "conta no
 * fio".
 */
const SMALL_NODE_WIDTH = 16
const HANDLE_WIDTH = 8
/**
 * Largura mínima da área de clique do chip. Uma tarefa de um dia tem um chip
 * de poucos pixels: sem uma área maior, clicar nela é quase impossível.
 */
const MIN_HIT_WIDTH = 18

/* Linhas-guia de data mostradas durante o arraste da barra. */
/** Largura da coluna de atividades (espelha o grid do quadro). */
const SIDE_COLUMN_WIDTH = 380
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
 * Duração da animação de troca de janela (a linha do tempo, um mês, uma
 * semana).
 *
 * Com o movimento reduzido do sistema, a troca é instantânea.
 */
const WINDOW_ANIM_MS = 450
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

/**
 * Os modos de arraste:
 *
 * - `move`: arrasta a barra e leva as duas datas juntas;
 * - `resize-start`/`resize-end`: os punhos da subtarefa;
 * - `adjust-start`/`adjust-end`: as etiquetas de data do quadro armado —
 *   cada uma mexe numa ponta só, sem mexer na outra.
 */
type DragMode = 'move' | 'resize-start' | 'resize-end' | 'adjust-start' | 'adjust-end'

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
  /** O começo da barra sem o recorte da janela (a âncora das etiquetas). */
  rawX: number
  /** A largura da barra sem o recorte da janela. */
  rawWidth: number
  y: number
  height: number
  /** A opacidade da linha (as que saem de cena se apagam). */
  opacity: number
  row: TimelineRow
}

/** O movimento reduzido do sistema: a troca de janela é instantânea. */
function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/**
 * A largura mínima para o rótulo da semana caber na coluna.
 *
 * A primeira e a última semana do mês podem ter um ou dois dias: a coluna
 * fica estreita demais para o rótulo, e a dica (com as datas) continua
 * dizendo qual é a semana.
 */
const WEEK_LABEL_MIN_WIDTH = 20

/** A suavização da animação: entra e sai sem pressa. */
function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
}

/**
 * Quadro do cronograma: coluna de atividades à esquerda e linha do tempo à
 * direita, no formato do desenho de referência (meses com as semanas de
 * calendário que os atravessam, linha da
 * tarefa atravessando a faixa e as subtarefas abaixo, mais claras).
 */
export function TimelineBoard(props: TimelineBoardProps) {
  const {
    rows,
    selectedIds,
    collapsedIds,
    readonly,
    dependencyView,
    activityNumbers,
    showDependencies,
    showAllDependencies,
    showAfterColumn = true,
    onOpenDetails,
    onMove,
    onLevelChange,
  } = props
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
  /**
   * O chip em modo de edição de datas.
   *
   * O modo liga quando o chip é segurado (as linhas-guia aparecem) e
   * **fica ligado depois de soltar o mouse**: é o que permite arrastar o
   * início e o fim um de cada vez. Só o Esc desliga.
   */
  const [armedId, setArmedId] = useState<string | null>(null)
  const armedRef = useRef<string | null>(null)
  // Rolagem do quadro: as linhas-guia acompanham o conteúdo visível.
  const [scrollPos, setScrollPos] = useState({ left: 0, top: 0 })
  // A pilha de janelas: a linha do tempo, um mês, uma semana. A pilha é o
  // caminho de volta (cada nível empilha o anterior).
  const [windows, setWindows] = useState<TimelineWindow[]>([{ level: 'months', key: null }])
  // A animação em curso entre duas janelas.
  const [transition, setTransition] = useState<{
    from: TimelineWindow
    to: TimelineWindow
    startedAt: number
    /** A rolagem no começo da animação (a janela entra pela esquerda). */
    scroll: number
  } | null>(null)
  // O progresso da animação (0 = na janela de origem, 1 = na de destino).
  const [progress, setProgress] = useState(1)

  const selected = useMemo(() => new Set(selectedIds), [selectedIds])

  /**
   * O agrupamento (o cronograma na composição) está aberto?
   *
   * Aberto é o mesmo que "não recolhido": as atividades dele estão na tela.
   */
  const isOpenGroup = useCallback(
    (row: TimelineRow): boolean =>
      Boolean(props.groupIds?.has(row.id)) && !collapsedIds.has(row.id),
    [collapsedIds, props.groupIds],
  )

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
      // Com o quadro armado, a lista de atividades fica de fora: o modo de
      // edicao de datas tem prioridade sobre a selecao.
      if (armedRef.current) return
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

  /**
   * A animação da troca de janela: a câmera caminha da janela de origem
   * para a de destino e a rolagem volta ao começo (a janela entra pela
   * esquerda).
   */
  useEffect(() => {
    if (!transition) return
    let frame = 0
    const step = (now: number) => {
      const raw = Math.min(1, (now - transition.startedAt) / WINDOW_ANIM_MS)
      const eased = easeInOutCubic(raw)
      setProgress(eased)
      const timeline = timelineRef.current
      if (timeline && transition.scroll > 0) {
        timeline.scrollLeft = transition.scroll * (1 - eased)
      }
      if (raw < 1) {
        frame = requestAnimationFrame(step)
      } else {
        setProgress(1)
        setTransition(null)
      }
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [transition])

  // Espelho do estado do quadro armado para o handler de rolagem.
  useEffect(() => {
    armedRef.current = armedId
  }, [armedId])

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

  // A largura disponível: a escala e a câmera dependem dela.
  // A margem de 2px evita que o conteúdo ultrapasse a área por fração de pixel
  // (o que faria a barra de rolagem horizontal oscilar).
  const availableWidth = Math.max(0, viewport.width - 2)
  // Meses: dividem a largura disponível; acima do limite, a linha do tempo rola.
  // A escala é sempre a da linha do tempo inteira: focar um mês ou uma
  // semana é olhar a mesma base de outro jeito, não trocar a base.
  const scale = useMemo(() => buildTimelineScale(rows, availableWidth), [rows, availableWidth])

  // A janela exibida e a janela de origem da animação.
  const currentWindow = windows[windows.length - 1]
  const fromWindow = transition ? transition.from : currentWindow

  // A câmera: como a linha do tempo-base é projetada no canvas. Na animação,
  // ela caminha da janela de origem para a de destino.
  const camera = useMemo(() => {
    const to = timelineCamera(scale, currentWindow, availableWidth)
    if (!transition) return to
    const from = timelineCamera(scale, fromWindow, availableWidth)
    return cameraBetween(from, to, progress)
  }, [scale, currentWindow, fromWindow, availableWidth, transition, progress])

  // Linhas: crescem até ocuparem a altura disponível; acima do limite, rolam.
  // Na animação, as linhas que não pertencem à janela saem de cena (a altura
  // vai a zero) e as que entram tomam o lugar delas.
  const rowLayout = useMemo(() => {
    const height = Math.max(0, viewport.height - HEADER_HEIGHT)
    const fromIds = new Set(rowsInWindow(scale, rows, fromWindow))
    const toIds = new Set(rowsInWindow(scale, rows, currentWindow))
    const heightsFrom = new Map(
      fitTimelineRows(
        rows.filter((row) => fromIds.has(row.id)),
        height,
      ).map((row) => [row.id, row.height]),
    )
    const heightsTo = new Map(
      fitTimelineRows(
        rows.filter((row) => toIds.has(row.id)),
        height,
      ).map((row) => [row.id, row.height]),
    )
    const items: { row: TimelineRow; y: number; height: number; opacity: number }[] = []
    let y = 0
    for (const row of rows) {
      const inFrom = fromIds.has(row.id)
      const inTo = toIds.has(row.id)
      const from = inFrom ? heightsFrom.get(row.id) ?? 0 : 0
      const to = inTo ? heightsTo.get(row.id) ?? 0 : 0
      const item = {
        row,
        y,
        height: from + (to - from) * progress,
        opacity: (inFrom ? 1 : 0) + ((inTo ? 1 : 0) - (inFrom ? 1 : 0)) * progress,
      }
      items.push(item)
      y += item.height
    }
    return { items, totalHeight: y }
  }, [scale, rows, fromWindow, currentWindow, viewport.height, progress])

  // Os rótulos do cabeçalho: os da janela de origem saem de cena enquanto os
  // da janela de destino entram.
  const headerSlots = useMemo(() => {
    const toSlots = buildTimelineSlots(scale, camera, currentWindow)
    if (!transition) return toSlots.map((slot) => ({ ...slot, opacity: 1 }))
    const fromSlots = buildTimelineSlots(scale, camera, fromWindow)
    return [
      ...fromSlots.map((slot) => ({ ...slot, key: 'de-' + slot.key, opacity: 1 - progress })),
      ...toSlots.map((slot) => ({ ...slot, key: 'para-' + slot.key, opacity: progress })),
    ]
  }, [scale, camera, currentWindow, fromWindow, transition, progress])

  // A grade vertical espelha o cabeçalho: os separadores saem dos mesmos
  // rótulos, e por isso andam junto com eles na troca de janela.
  const gridLines = useMemo(() => {
    const lines: { key: string; x: number; opacity: number }[] = []
    for (const slot of headerSlots) {
      if (slot.row === 0) {
        if (!props.showColumnLines) continue
        lines.push({ key: 'mes-' + slot.key, x: slot.x, opacity: slot.opacity })
        continue
      }
      // As semanas (ou os dias) só são separadas depois da primeira.
      if (!props.showColumnLines || !props.showWeekLines) continue
      if (slot.firstInGroup) continue
      lines.push({ key: 'grade-' + slot.key, x: slot.x, opacity: slot.opacity * 0.35 })
    }
    return lines
  }, [headerSlots, props.showColumnLines, props.showWeekLines])

  // As barras: a posição vem da câmera, e as que saem da janela são
  // cortadas nas bordas (sem perder a parte visível).
  const { boxes, totalHeight } = useMemo(() => {
    const list: RowBox[] = []
    for (const item of rowLayout.items) {
      const row = item.row
      const start = row.start
      const end = row.end
      const x = start ? xInCamera(scale, camera, start) : 0
      const endX =
        start && end ? xInCamera(scale, camera, dateFromDayIndex(dayIndex(end) + 1)) : x
      // A barra sem o recorte da janela: as etiquetas de setor são ancoradas
      // nela, para que apontem para a mesma data em qualquer visão.
      const rawX = start ? xInCameraRaw(scale, camera, start) : 0
      const rawEndX =
        start && end ? xInCameraRaw(scale, camera, dateFromDayIndex(dayIndex(end) + 1)) : rawX
      list.push({
        id: row.id,
        x,
        width: Math.max(0, endX - x),
        rawX,
        rawWidth: Math.max(0, rawEndX - rawX),
        y: item.y,
        height: item.height,
        opacity: item.opacity,
        row,
      })
    }
    return { boxes: list, totalHeight: rowLayout.totalHeight }
  }, [rowLayout, scale, camera])

  const boxById = useMemo(() => new Map(boxes.map((box) => [box.id, box])), [boxes])

  // Respiro à direita: o desenho do gráfico termina antes da borda, para que a
  // barra e o ponto de dependência não fiquem cortados.
  // Na janela de um mês ou de uma semana, o conteúdo é a própria largura
  // disponível (a janela ocupa o canvas inteiro); na linha do tempo
  // inteira, é a escala dos meses, que rola quando há mais de oito.
  const contentWidth = useMemo(() => {
    const whole = scale.width + TIMELINE_RIGHT_PADDING
    const focused = availableWidth
    // Durante a animação a largura não muda: a barra de rolagem não pode
    // aparecer e sumir no meio do caminho.
    if (transition) return fromWindow.level === 'months' ? whole : focused
    return currentWindow.level === 'months' ? whole : focused
  }, [scale.width, availableWidth, transition, fromWindow.level, currentWindow.level])

  /**
   * Abre uma janela: um mês, uma semana. A janela nova empilha a anterior,
   * e é o caminho de volta (Esc, o rótulo de contexto).
   */
  const openWindow = useCallback(
    (target: TimelineWindow) => {
      const current = windows[windows.length - 1]
      if (current.level === target.level && current.key === target.key) return
      const timeline = timelineRef.current
      // Trocar de semana substitui a janela atual; descer um nível empilha
      // (e é a pilha que guarda o caminho de volta).
      const next =
        current.level === target.level
          ? [...windows.slice(0, -1), target]
          : [...windows, target]
      setWindows(next)
      // Com o movimento reduzido, a troca é instantânea.
      if (prefersReducedMotion()) {
        setTransition(null)
        setProgress(1)
        return
      }
      setTransition({
        from: current,
        to: target,
        startedAt: performance.now(),
        scroll: timeline ? timeline.scrollLeft : 0,
      })
      setProgress(0)
    },
    [windows],
  )

  /** Volta um nível da visualização. */
  const closeWindow = useCallback(() => {
    if (windows.length <= 1) return
    const current = windows[windows.length - 1]
    const previous = windows[windows.length - 2]
    const timeline = timelineRef.current
    setWindows(windows.slice(0, -1))
    if (prefersReducedMotion()) {
      setTransition(null)
      setProgress(1)
      return
    }
    setTransition({
      from: current,
      to: previous,
      startedAt: performance.now(),
      scroll: timeline ? timeline.scrollLeft : 0,
    })
    setProgress(0)
  }, [windows])

  /** Clique no cabeçalho: abre a janela do rótulo ou volta um nível. */
  const handleSlotClick = useCallback(
    (slot: TimelineSlot) => {
      if (transition) return
      if (slot.kind === 'month') {
        if (currentWindow.level === 'months') {
          openWindow({ level: 'month', key: slot.key })
        } else {
          closeWindow()
        }
        return
      }
      if (slot.kind === 'week' && slot.row === 0) {
        closeWindow()
        return
      }
      if (slot.kind === 'week' && slot.monthKey && slot.weekIndex !== undefined) {
        const month = scale.months.find((item) => item.key === slot.monthKey)
        if (!month) return
        openWindow(weekWindowForColumn(month, slot.weekIndex))
      }
    },
    [closeWindow, currentWindow.level, openWindow, scale.months, transition],
  )

  /** A semana anterior ou a seguinte. */
  const shiftWeek = useCallback(
    (direction: number) => {
      if (currentWindow.level !== 'week' || !currentWindow.key) return
      const next = dateFromDayIndex(dayIndex(currentWindow.key) + direction * 7)
      openWindow({ level: 'week', key: next })
    },
    [currentWindow, openWindow],
  )

  // Avisa a página sobre o nível da visualização: ela liga as divisórias
  // das semanas ao entrar no mês ou na semana.
  useEffect(() => {
    onLevelChange?.(currentWindow.level)
  }, [currentWindow.level, onLevelChange])

  // Esc volta um nível da visualização (quando não há arraste em curso).
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      if (dragRef.current) return
      closeWindow()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [closeWindow])

  // Coluna "Após": as predecessoras de cada linha, com o papel do vínculo.
  // Só entram as predecessoras que são atividades reais (com número): os
  // agrupamentos não recebem número.
  const afterByRow = useMemo(() => {
    const map = new Map<string, { number: number; role: ChainRole }[]>()
    for (const link of dependencyView.links) {
      const source = activityNumbers.get(link.predecessorId)
      if (source === undefined) continue
      const list = map.get(link.target) ?? []
      list.push({ number: source, role: link.role })
      map.set(link.target, list)
    }
    for (const list of map.values()) list.sort((a, b) => a.number - b.number)
    return map
  }, [activityNumbers, dependencyView.links])

  // Linhas exibidas: todas com "Mostrar todas" ligado, senão só a cadeia.
  const visibleLinks = useMemo(() => {
    if (!showDependencies) return []
    // Durante a animação, os elos ficam fora: o traçado das linhas é caro e
    // seria refeito a cada quadro.
    if (transition) return []
    if (showAllDependencies) return dependencyView.links
    return dependencyView.links.filter((link) => link.role !== 'neutral')
  }, [dependencyView.links, showAllDependencies, showDependencies, transition])

  // Traçado de todas as linhas de dependência em conjunto. O roteador global
  // enxerga todos os chips e os elos já traçados: as portas são distribuídas,
  // cada elo ocupa um trilho livre e só há ponte quando o cruzamento é
  // inevitável — nunca por dentro de um chip.
  const drawnLinks = useMemo(() => {
    const requests: DependencyRouteRequest[] = []
    for (const link of visibleLinks) {
      const from = boxById.get(link.source)
      const to = boxById.get(link.target)
      if (!from || !to) continue
      requests.push({
        id: link.id,
        source: {
          rowId: from.id,
          x: from.x,
          y: from.y,
          width: Math.max(from.width, 3),
          height: from.height,
          barHeight: barHeightOf(from),
        },
        target: {
          rowId: to.id,
          x: to.x,
          y: to.y,
          width: Math.max(to.width, 3),
          height: to.height,
          barHeight: barHeightOf(to),
        },
      })
    }
    const obstacles = boxes.map((box) => ({
      rowId: box.id,
      x: box.x,
      y: box.y,
      width: Math.max(box.width, 3),
      height: box.height,
      barHeight: barHeightOf(box),
    }))
    const routes = routeDependencyPaths(requests, {
      bounds: { left: 0, top: 0, right: contentWidth, bottom: totalHeight },
      obstacles,
    })
    const list: { link: DependencyLinkView; path: DependencyPath }[] = []
    for (const link of visibleLinks) {
      const path = routes.get(link.id)
      if (path) list.push({ link, path })
    }
    return list
  }, [visibleLinks, boxes, boxById, contentWidth, totalHeight])

  /**
   * Linhas-guia de data: saem do inicio e do fim da barra arrastada ate o
   * cabecalho, cada uma com a data da extremidade. As datas vem do periodo
   * efetivo da linha, ou seja, exatamente o que sera gravado.
   */
  const guides = useMemo(() => {
    // As linhas-guia ficam à vista quando o chip está armado (o estado
    // sobrevive ao soltar o mouse) ou enquanto ele é arrastado.
    const targetId = armedId ?? (drag && drag.mode === 'move' ? drag.taskId : null)
    if (!targetId) return null
    const box = boxById.get(targetId)
    if (!box || !box.row.start || !box.row.end) return null
    const startX = SIDE_COLUMN_WIDTH + box.x - scrollPos.left
    const endX = SIDE_COLUMN_WIDTH + box.x + box.width - scrollPos.left
    const barY = HEADER_HEIGHT + box.y + box.height / 2 - scrollPos.top
    // Etiquetas que colidem vao para lados opostos, sem mover as linhas.
    const distance = Math.abs(endX - startX)
    const gap = GUIDE_LABEL_WIDTH + 6
    const push = distance < gap ? (gap - distance) / 2 : 0
    return {
      taskId: targetId,
      startX,
      endX,
      barY,
      startLabelX: startX - push,
      endLabelX: endX + push,
      startLabel: formatDayMonthBR(box.row.start),
      endLabel: formatDayMonthBR(box.row.end),
      tint: softTintColor(box.row.groupColor),
    }
  }, [armedId, boxById, drag, scrollPos])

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
   * Liga o modo de edição de datas do chip.
   *
   * O modo fica ligado depois de soltar o mouse: enquanto ele valer, só
   * a pontas de data do chip respondem (as etiquetas de início e de fim).
   * O Esc desliga.
   */
  const arm = useCallback((taskId: string) => {
    armedRef.current = taskId
    setArmedId(taskId)
  }, [])

  /** Desliga o modo de edição de datas. */
  const disarm = useCallback(() => {
    armedRef.current = null
    setArmedId(null)
  }, [])

  /**
   * Segurar o chip mostra as linhas-guia de data. Um clique rapido nao
   * segura o bastante e mantem o comportamento de sempre.
   */
  const startHold = useCallback((taskId: string) => {
    if (holdTimerRef.current !== null) return
    holdTimerRef.current = window.setTimeout(() => {
      holdTimerRef.current = null
      holdRef.current = true
      arm(taskId)
      syncScroll()
    }, HOLD_DELAY_MS)
  }, [arm, syncScroll])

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
      if (mode === 'move') startHold(box.id)
      event.preventDefault()
    },
    [pointerPosition, readonly, startHold],
  )

  /**
   * O chip armado trava o resto do quadro: com o modo de edicao de datas
   * ligado, so as pontas do chip selecionado respondem ao ponteiro.
   *
   * O `id` e a peca clicada: quando ela e o proprio chip armado, o
   * arraste do corpo da barra continua valendo.
   */
  const isBlockedByArm = useCallback((id?: string) => {
    const armed = armedRef.current
    if (!armed) return false
    return armed !== id
  }, [])

  /**
   * Comeca o arraste de uma ponta do periodo.
   *
   * A etiqueta de data e uma peca HTML sobre o SVG: por isso quem captura
   * o ponteiro e a etiqueta, e e ela que repassa o movimento ao quadro.
   */
  const beginEdgeDrag = useCallback(
    (edge: 'start' | 'end', event: React.PointerEvent) => {
      if (readonly) return
      const taskId = armedRef.current
      if (!taskId) return
      // Duas pontas ao mesmo tempo nao fazem sentido: so um arraste vale.
      if (dragRef.current) return
      const box = boxById.get(taskId)
      if (!box || !box.row.start || !box.row.end) return
      const position = pointerPosition(event)
      const state: DragState = {
        mode: edge === 'start' ? 'adjust-start' : 'adjust-end',
        taskId,
        wasSelected: true,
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
      event.stopPropagation()
      // A captura fica com a etiqueta: o ponteiro pode sair dela.
      event.currentTarget.setPointerCapture(event.pointerId)
    },
    [boxById, pointerPosition, readonly],
  )

  const handlePointerMove = useCallback(
    (event: PointerEvent) => {
      const state = dragRef.current
      if (!state) return
      const position = pointerPosition(event)
      const days = Math.round(
        (position.x - state.originX) / (pixelsPerDay(scale) * camera.k),
      )
      const next: DragState = { ...state, pointerX: position.x, pointerY: position.y }
      dragRef.current = next
      setDrag(next)

      // Mover além do limite já é um arraste: as linhas-guia aparecem.
      if (state.mode === 'move') {
        const movedX = Math.abs(position.x - state.originX)
        const movedY = Math.abs(position.y - state.originY)
        if (movedX > DRAG_THRESHOLD_PX || movedY > DRAG_THRESHOLD_PX) {
          holdRef.current = true
          arm(state.taskId)
          syncScroll()
        }
      }

      if (state.mode === 'move') {
        props.onMove(state.taskId, dateFromDayIndex(dayIndex(state.start) + days), dateFromDayIndex(dayIndex(state.end) + days))
      } else if (state.mode === 'resize-start') {
        props.onResize(state.taskId, dateFromDayIndex(dayIndex(state.start) + days), state.end)
      } else if (state.mode === 'resize-end') {
        props.onResize(state.taskId, state.start, dateFromDayIndex(dayIndex(state.end) + days))
      } else if (state.mode === 'adjust-start') {
        // Só a ponta de início se mexe: a outra ponta fica como estava.
        props.onAdjustEdge(state.taskId, 'start', dateFromDayIndex(dayIndex(state.start) + days))
      } else if (state.mode === 'adjust-end') {
        props.onAdjustEdge(state.taskId, 'end', dateFromDayIndex(dayIndex(state.end) + days))
      }
    },
    [arm, camera.k, pointerPosition, props, scale, syncScroll],
  )

  const handlePointerUp = useCallback(
    () => {
      const state = dragRef.current
      // Segurar o chip (para mudar a data) nao deve abrir o modal ao soltar.
      const wasHeld = holdRef.current
      dragRef.current = null
      setDrag(null)
      clearHold()
      if (!state) return

      // O arraste de uma ponta termina junto com o arraste: a etiqueta
      // continua ao alcance do ponteiro, mas o arrasto em si já acabou.
      if (state.mode === 'adjust-start' || state.mode === 'adjust-end') return

      // O chip armado continua armado depois de soltar o mouse: e o que
      // permite mexer numa ponta so. Sem isso, o estado sumiria junto
      // com o ponteiro.
      if (state.mode === 'move' && wasHeld) {
        arm(state.taskId)
        return
      }

      // Com o quadro armado, o clique no chip nao desarma nem abre os
      // detalhes: o overlay deixa passar so o arraste das pontas.
      if (armedRef.current) return

      disarm()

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

    },
    [alignColumnToChart, arm, clearHold, disarm, noteClick, props],
  )

  /**
   * Cancela o arraste: a atividade volta a posicao original, sem gravar.
   * Usado pelo Esc e pela cancelacao do ponteiro.
   */
  const cancelDrag = useCallback(() => {
    const state = dragRef.current
    dragRef.current = null
    setDrag(null)
    clearHold()
    // O Esc desliga o modo de edicao de datas.
    disarm()
    if (state && state.mode === 'move') {
      // Desfaz o deslocamento: as datas voltam as do inicio do arraste.
      onMove(state.taskId, state.start, state.end)
    }
  }, [clearHold, disarm, onMove])

  // Soltar o ponteiro fora do grafico encerra o arraste; Esc e a
  // cancelacao do ponteiro devolvem a atividade a posicao original.
  useEffect(() => {
    if (!drag && !armedId) return
    const stop = () => {
      dragRef.current = null
      setDrag(null)
      clearHold()
      // Soltar fora do grafico encerra o arraste, mas o chip segue armado:
      // o estado sobrevive ao mouse (as etiquetas continuam ao alcance).
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      cancelDrag()
    }
    window.addEventListener('pointerup', stop)
    window.addEventListener('pointercancel', cancelDrag)
    // A captura faz o arraste tratar o Esc antes de a página limpar a seleção.
    window.addEventListener('keydown', onKeyDown, true)
    return () => {
      window.removeEventListener('pointerup', stop)
      window.removeEventListener('pointercancel', cancelDrag)
      window.removeEventListener('keydown', onKeyDown, true)
    }
  }, [armedId, cancelDrag, clearHold, drag])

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
    return xInCamera(scale, camera, today)
  }, [scale, camera])

  /**
   * O chip esta armado (o estado de edicao de datas sobreviveu ao
   * mouse)? As etiquetas de data viram alcas de arraste nessa hora.
   */
  const armed = armedId !== null && guides?.taskId === armedId

  return (
    <div className="cg-board">
      <div className="cg-board-inner" ref={innerRef}>
          {/* Coluna de atividades */}
          <div
            className={'cg-board-side' + (showAfterColumn ? '' : ' cg-board-side--no-after')}
            ref={sideRef}
            onClick={(event) => {
              // O espaço vazio da coluna de atividades também desmarca.
              if (event.target === event.currentTarget && !isBlockedByArm()) {
                props.onClearSelection()
              }
            }}
          >
            <TooltipProvider delay={300}>
              <div
                className="cg-board-side-rows"
                ref={sideScrollRef}
                onClick={(event) => {
                  // O espaço vazio abaixo das linhas também desmarca.
                  if (event.target === event.currentTarget && !isBlockedByArm()) {
                    props.onClearSelection()
                  }
                }}
              >
                {/* O cabeçalho fica dentro da rolagem (preso no topo) para
                    compartilhar a barra com as linhas: com a barra fora, o
                    "Após" do cabeçalho desalinhava das etiquetas. */}
                <div className="cg-board-side-head">
                  <div className="cg-board-side-head-main">
                    <span className="cg-board-side-head-title">
                      {props.sideHeadLabel ?? SIDE_HEAD_LABEL}
                    </span>
                    <div className="cg-board-side-head-tools">
                      <button
                        type="button"
                        aria-label="Expandir todas as subtarefas"
                        title="Expandir todas as subtarefas"
                        disabled={!props.canExpandAll}
                        onClick={() => props.onExpandAll?.()}
                      >
                        <UnfoldVertical aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        aria-label="Fechar todas as subtarefas"
                        title="Fechar todas as subtarefas"
                        disabled={!props.canCollapseAll}
                        onClick={() => props.onCollapseAll?.()}
                      >
                        <FoldVertical aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                  {showAfterColumn ? <span className="cg-board-side-head-after">Após</span> : null}
                </div>
                {rowLayout.items.map((item) => {
                  const row = item.row
                  // A linha que não pertence à janela some de cena.
                  if (item.opacity <= 0.01) return null
                  const isSelected = selected.has(row.id)
                  const role = dependencyView.roles.get(row.id) ?? 'neutral'
                  const accent = roleColor(role, 'var(--cg-text-muted)')
                  const dimmed = dependencyView.chainActive && role === 'neutral'
                  // A linha de um agrupamento não mostra predecessoras: ela é
                  // apenas o agrupamento das atividades reais.
                  const after = row.hasChildren ? [] : (afterByRow.get(row.id) ?? [])
                  // O cronograma aberto se distingue: o nome ganha a cor e a
                  // fonte de seção, e a linha ganha o marcador na borda.
                  const isGroup = Boolean(props.groupIds?.has(row.id))
                  const groupOpen = isGroup && !collapsedIds.has(row.id)
                  return (
                    <div
                      key={row.id}
                      className={
                        'cg-board-row ' +
                        (row.kind === 'task' ? 'cg-board-row-task' : 'cg-board-row-subtask') +
                        ' cg-board-row-depth-' +
                        row.depth +
                        (isSelected ? ' cg-board-row-selected' : '') +
                        (isGroup ? ' cg-board-row-group' : '') +
                        (groupOpen ? ' cg-board-row-group-open' : '')
                      }
                      style={{
                        height: item.height,
                        opacity: (dimmed ? 0.45 : 1) * item.opacity,
                        boxShadow: groupOpen ? 'inset 2px 0 0 ' + row.color : undefined,
                      }}
                      onClick={() => {
                        // Um clique seleciona a linha; um segundo clique, fora
                        // do duplo clique, desmarca.
                        selectFromList(row.id)
                      }}
                      onDoubleClick={() => {
                        // Dois cliques abrem o modal da folha de caderno.
                        // Com o quadro armado, o duplo clique e absorvido
                        // pelo modo de edicao de datas.
                        if (armedRef.current) return
                        onOpenDetails(row.id)
                      }}
                    >
                      <span className="cg-board-row-number" style={accent ? { color: accent } : undefined}>
                        {row.number > 0 ? row.number : ''}
                      </span>
                      <span className="cg-board-row-name-cell">
                        {row.kind === 'task' && row.hasChildren ? (
                          <button
                            type="button"
                            className="cg-board-chevron"
                            aria-label={collapsedIds.has(row.id) ? 'Expandir subtarefas' : 'Recolher subtarefas'}
                            onClick={(event) => {
                              event.stopPropagation()
                              props.onToggleCollapse(row.id)
                            }}
                            onDoubleClick={(event) => {
                              // O botão de recolher não abre a folha de caderno:
                              // ele é o gesto de expandir, não o de abrir.
                              event.stopPropagation()
                            }}
                          >
                            {collapsedIds.has(row.id) ? (
                              <ChevronRight aria-hidden="true" />
                            ) : (
                              <ChevronDown aria-hidden="true" />
                            )}
                          </button>
                        ) : null}
                        <span
                          className="cg-board-row-name"
                          style={groupOpen ? { color: row.color } : undefined}
                        >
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
                      </span>
                      {showAfterColumn ? (
                        <span className="cg-board-row-after">
                          {after.length === 0
                            ? null
                            : after.slice(0, 2).map((item, index) => (
                                <span
                                  key={item.number + '-' + index}
                                  className={'cg-after-chip cg-after-chip-' + item.role}
                                >
                                  {item.number}
                                </span>
                              ))}
                          {after.length > 2 ? (
                            <span className="cg-after-chip cg-after-chip-neutral">+{after.length - 2}</span>
                          ) : null}
                        </span>
                      ) : null}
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
              // Só interessa quando ha algo armado ou em arraste.
              if (!armedRef.current && !dragRef.current) return
              syncScroll()
            }}
          >
            <div className="cg-board-scale" style={{ width: contentWidth, height: HEADER_HEIGHT }}>
              {headerSlots.map((slot) =>
                slot.row === 0 ? (
                  <button
                    key={slot.key}
                    type="button"
                    className={
                      'cg-board-month' +
                      (currentWindow.level === 'month' || currentWindow.level === 'week'
                        ? ' cg-board-month-context'
                        : '')
                    }
                    style={{
                      left: slot.x,
                      width: Math.max(0, slot.width),
                      opacity: slot.opacity,
                    }}
                    title={slot.detail}
                    disabled={Boolean(transition)}
                    onClick={() => handleSlotClick(slot)}
                  >
                    {slot.label}
                  </button>
                ) : (
                  <button
                    key={slot.key}
                    type="button"
                    className={'cg-board-week' + (slot.kind === 'day' ? ' cg-board-day' : '')}
                    style={{
                      left: slot.x,
                      width: Math.max(0, slot.width),
                      opacity: slot.opacity,
                    }}
                    title={slot.detail}
                    disabled={Boolean(transition) || slot.kind === 'day'}
                    onClick={() => handleSlotClick(slot)}
                  >
                    {slot.kind === 'week' && slot.width < WEEK_LABEL_MIN_WIDTH ? '' : slot.label}
                  </button>
                ),
              )}
              {currentWindow.level === 'week' && !transition ? (
                <>
                  <button
                    type="button"
                    className="cg-board-nav cg-board-nav-prev"
                    title="Semana anterior"
                    aria-label="Semana anterior"
                    onClick={() => shiftWeek(-1)}
                  >
                    <ChevronLeft aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="cg-board-nav cg-board-nav-next"
                    title="Semana seguinte"
                    aria-label="Semana seguinte"
                    onClick={() => shiftWeek(1)}
                  >
                    <ChevronRight aria-hidden="true" />
                  </button>
                </>
              ) : null}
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
                // Com o quadro armado, o vazio nao desmarca: o modo de
                // edicao de datas tem prioridade sobre a selecao.
                if (isBlockedByArm()) return
                props.onClearSelection()
              }}
              onPointerMove={(event) => {
                if (dragRef.current) handlePointerMove(event.nativeEvent)
              }}
              onPointerUp={() => {
                if (dragRef.current) handlePointerUp()
              }}
            >
              {/* Setas que entram na sucessora (uma por cor da cadeia). */}
              <defs>
                <marker
                  id="cg-arrow-before"
                  viewBox="0 0 10 10"
                  refX="9"
                  refY="5"
                  markerWidth="4"
                  markerHeight="4"
                  orient="auto"
                >
                  <path d="M 0 1 L 9 5 L 0 9 z" fill={DEPENDENCY_BEFORE_COLOR} />
                </marker>
                <marker
                  id="cg-arrow-after"
                  viewBox="0 0 10 10"
                  refX="9"
                  refY="5"
                  markerWidth="4"
                  markerHeight="4"
                  orient="auto"
                >
                  <path d="M 0 1 L 9 5 L 0 9 z" fill={DEPENDENCY_AFTER_COLOR} />
                </marker>
                <marker
                  id="cg-arrow-neutral"
                  viewBox="0 0 10 10"
                  refX="9"
                  refY="5"
                  markerWidth="4"
                  markerHeight="4"
                  orient="auto"
                >
                  <path d="M 0 1 L 9 5 L 0 9 z" fill={DEPENDENCY_NEUTRAL_COLOR} />
                </marker>
              </defs>

              {/* Grade vertical: os separadores de mes e as divisorias das
                  semanas (ou dos dias). A linha do dia de hoje permanece
                  sempre. */}
              <g>
                {gridLines.map((line) => (
                  <line
                    key={line.key}
                    x1={line.x}
                    y1={0}
                    x2={line.x}
                    y2={totalHeight}
                    className="cg-grid-line"
                    opacity={line.opacity}
                  />
                ))}
                {props.showTodayLine && todayX !== null ? (
                  <line x1={todayX} y1={0} x2={todayX} y2={totalHeight} className="cg-today-line" />
                ) : null}
              </g>

              {/* Linha de cada linha: atravessa a faixa inteira (tarefa e subtarefa) */}
              {boxes.map((box) => {
                const y = box.y + box.height / 2
                if (box.opacity <= 0.01) return null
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
                // O cronograma aberto não tem chip: a linha branca da seleção
                // ficaria solta no vazio, sem nada para ancorá-la.
                if (isOpenGroup(box.row)) return null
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



              {/* Linhas de dependência (desenhadas sob as barras) */}
              <g>
                {drawnLinks.map(({ link, path }) => (
                  <path
                    key={link.id}
                    d={path.d}
                    className={'cg-link-line' + (link.conflict ? ' cg-link-line-conflict' : '')}
                    stroke={linkColor(link.role)}
                    markerEnd={`url(#${markerIdOf(link.role)})`}
                  />
                ))}
              </g>

              {/* Divisórias dos cronogramas abertos: a faixa da linha com a
                  cor do cronograma e o fio que separa um cronograma do
                  outro. */}
              <g>
                {boxes.map((box) => {
                  const row = box.row
                  if (!isOpenGroup(row)) return null
                  if (box.opacity <= 0.01) return null
                  return (
                    <g key={'grupo-' + row.id} className="cg-group-band" opacity={box.opacity}>
                      <rect
                        x={0}
                        y={box.y}
                        width={contentWidth}
                        height={box.height}
                        fill={withAlpha(row.color, 0.08)}
                      />
                      <line
                        x1={0}
                        y1={box.y}
                        x2={contentWidth}
                        y2={box.y}
                        stroke={row.color}
                        strokeWidth={1}
                        opacity={0.6}
                      />
                    </g>
                  )
                })}
              </g>

              {/* Barras */}
              <g>
                {boxes.map((box) => {
                  const row = box.row
                  if (!row.start || !row.end) return null
                  // A linha que não pertence à janela some de cena.
                  if (box.opacity <= 0.01) return null
                  // O chip do cronograma aberto não é desenhado: quem fala
                  // são as atividades dele.
                  if (isOpenGroup(row)) return null
                  const isTask = row.kind === 'task'
                  const barHeight = isTask ? TASK_BAR_HEIGHT : SUBTASK_BAR_HEIGHT
                  const centerY = box.y + box.height / 2
                  const barY = centerY - barHeight / 2
                  const progress = Math.min(100, Math.max(0, row.progress))
                  const doneWidth = (box.width * progress) / 100
                  const isSelected = selected.has(row.id)
                  // Papel da linha na cadeia exibida (antes, depois, selecionada).
                  const role = dependencyView.roles.get(row.id) ?? 'neutral'
                  const chainOn = dependencyView.chainActive
                  const barColor = chainOn ? roleColor(role, row.color) : row.color
                  const dimmed = chainOn && role === 'neutral'
                  // O desenho do chip e a sua area de clique: a area e maior
                  // (e transparente), para que uma tarefa de um dia continue
                  // facil de acertar. Nos chips curtos, os punhos de
                  // redimensionamento encolhem para nao cobri-la.
                  const barWidth = Math.max(box.width, 3)
                  // Nó pequeno: a pílula é quase um ponto e precisa do anel para
                  // não se confundir com a linha que passa por trás.
                  const isSmallNode = barWidth <= SMALL_NODE_WIDTH
                  const hitWidth = Math.max(barWidth, MIN_HIT_WIDTH)
                  const hitX = Math.max(0, box.x + barWidth / 2 - hitWidth / 2)
                  const handleWidth = Math.min(HANDLE_WIDTH, Math.max(3, barWidth / 3))
                  // Barra sendo segurada para o arraste.
                  const isGrabbing = drag?.mode === 'move' && drag.taskId === row.id
                  return (
                    <g
                      key={row.id}
                      className="cg-bar-group"
                      opacity={(dimmed ? 0.45 : 1) * box.opacity}
                    >
                      {isTask && row.labels.length > 0 ? (
                        // Os setores acompanham a barra (e não o topo da linha):
                        // com as linhas de altura dinâmica, a distância entre as
                        // etiquetas e a barra mudaria a cada redimensionamento.
                        <SectorChips
                          labels={row.labels}
                          color={barColor}
                          centerX={box.rawX + box.rawWidth / 2}
                          bottom={barY - 3}
                          top={box.y + 1}
                          minX={scrollPos.left}
                          maxX={scrollPos.left + viewport.width}
                        />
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
                          (isSmallNode ? ' cg-bar-small' : '') +
                          (isSelected ? ' cg-bar-selected' : '') +
                          (isGrabbing ? ' cg-bar-grabbing' : '')
                        }
                        fill={withAlpha(barColor, PENDING_BAR_OPACITY)}
                      />
                      {/* Área de clique do chip: maior que o desenho. */}
                      <rect
                        x={hitX}
                        y={barY}
                        width={hitWidth}
                        height={barHeight}
                        className="cg-bar-hit"
                        onPointerDown={(event) => {
                          // Com o quadro armado, os outros chips ficam de
                          // fora: o overlay deixa passar so o chip armado.
                          if (isBlockedByArm(row.id)) return
                          // O clique no chip alinha a coluna de atividades com o
                          // chip, para que o nome da atividade fique na mesma
                          // altura. O alinhamento acontece aqui (e não só no
                          // fim do arraste) porque o quadro somente leitura não
                          // inicia arraste nenhum.
                          alignColumnToChart()
                          const wasSelected = selected.has(row.id)
                          props.onSelect(row.id)
                          beginDrag('move', box, event, wasSelected)
                        }}
                        onDoubleClick={() => {
                          // Dois cliques seguidos abrem a folha de caderno.
                          // Com o quadro armado, o duplo clique e absorvido
                          // pelo modo de edicao de datas.
                          if (armedRef.current) return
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
                          fill={barColor}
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
                                x={Math.max(0, box.x - handleWidth / 2)}
                                y={barY}
                                width={handleWidth}
                                height={barHeight}
                                className="cg-bar-handle"
                                onPointerDown={(event) => {
                                  // Os punhos de redimensionamento ficam de
                                  // fora enquanto o quadro esta armado: a
                                  // ponta se ajusta pela etiqueta de data.
                                  if (armedRef.current) return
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
                                  // Os punhos de redimensionamento ficam de
                                  // fora enquanto o quadro esta armado: a
                                  // ponta se ajusta pela etiqueta de data.
                                  if (armedRef.current) return
                                  props.onSelect(row.id)
                                  beginDrag('resize-end', box, event)
                                }}
                              />
                            </>
                          ) : null}
                        </>
                      )}
                    </g>
                  )
                })}
              </g>

              {/* Aviso de conflito: a sucessora começa antes da predecessora */}
              <g>
                {drawnLinks.map(({ link, path }) =>
                  link.conflict ? (
                    <g
                      key={'aviso-' + link.id}
                      className="cg-link-warning"
                      transform={`translate(${path.marker.x} ${path.marker.y})`}
                    >
                      <title>A sucessora começa antes da predecessora</title>
                      <path d="M 0 -6.5 L 7 5.5 L -7 5.5 Z" fill="#f5636d" stroke="#0e2137" strokeWidth="1" />
                      <rect x="-0.7" y="-2.6" width="1.4" height="4" fill="#ffffff" rx="0.7" />
                      <circle cx="0" cy="3.3" r="0.9" fill="#ffffff" />
                    </g>
                  ) : null,
                )}
              </g>
            </svg>
          </div>
        </div>
      {guides ? (
        <div
          className="cg-drag-guides"
          style={{ '--cg-guide-color': guides.tint } as React.CSSProperties}
        >
          <span
            className="cg-guide-line"
            aria-hidden="true"
            style={{ left: guides.startX, top: GUIDE_LINE_TOP, height: Math.max(0, guides.barY - GUIDE_LINE_TOP) }}
          />
          <span
            className="cg-guide-line"
            aria-hidden="true"
            style={{ left: guides.endX, top: GUIDE_LINE_TOP, height: Math.max(0, guides.barY - GUIDE_LINE_TOP) }}
          />
          {/* As etiquetas de data sao as alcas do quadro armado: arrastar a
              da esquerda mexe so no inicio, a da direita so no fim. */}
          <button
            type="button"
            className={'cg-guide-label' + (armed ? ' cg-guide-label--handle' : '')}
            disabled={!armed}
            aria-label={'Ajustar a data de inicio (' + guides.startLabel + ')'}
            style={{
              left: guides.startLabelX - GUIDE_LABEL_WIDTH / 2,
              top: GUIDE_LABEL_TOP,
              background: guides.tint,
            }}
            onPointerDown={(event) => {
              if (!armed) return
              beginEdgeDrag('start', event)
            }}
            onPointerMove={(event) => {
              if (!armed) return
              handlePointerMove(event.nativeEvent)
            }}
          >
            {guides.startLabel}
          </button>
          <button
            type="button"
            className={'cg-guide-label' + (armed ? ' cg-guide-label--handle' : '')}
            disabled={!armed}
            aria-label={'Ajustar a data de fim (' + guides.endLabel + ')'}
            style={{
              left: guides.endLabelX - GUIDE_LABEL_WIDTH / 2,
              top: GUIDE_LABEL_TOP,
              background: guides.tint,
            }}
            onPointerDown={(event) => {
              if (!armed) return
              beginEdgeDrag('end', event)
            }}
            onPointerMove={(event) => {
              if (!armed) return
              handlePointerMove(event.nativeEvent)
            }}
          >
            {guides.endLabel}
          </button>
        </div>
      ) : null}
    </div>
  )
}

/** Altura da barra de uma linha (tarefa ou subtarefa). */
function barHeightOf(box: RowBox): number {
  return box.row.kind === 'task' ? TASK_BAR_HEIGHT : SUBTASK_BAR_HEIGHT
}

/**
 * Cor do papel na cadeia: o que vem antes é laranja, o que vem depois é
 * verde e o selecionado é branco.
 */
function roleColor(role: ChainRole, fallback: string): string {
  if (role === 'before') return DEPENDENCY_BEFORE_COLOR
  if (role === 'after') return DEPENDENCY_AFTER_COLOR
  if (role === 'selected') return SELECTED_NODE_COLOR
  return fallback
}

/** Cor da linha de dependência conforme o papel do vínculo. */
function linkColor(role: ChainRole): string {
  return roleColor(role, DEPENDENCY_NEUTRAL_COLOR)
}

/** Marcador da seta que entra na sucessora (um por cor). */
function markerIdOf(role: ChainRole): string {
  if (role === 'before') return 'cg-arrow-before'
  if (role === 'after') return 'cg-arrow-after'
  return 'cg-arrow-neutral'
}

/** Pixels por dia na escala (usado para converter o arraste em dias). */
function pixelsPerDay(scale: TimelineScale): number {
  const month = scale.months[0]
  if (!month) return 1
  return month.width / month.days
}
