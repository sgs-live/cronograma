import { useCallback, useEffect, useRef } from 'react'
import { Gantt, Willow, type IApi, type IColumnConfig, type ILink, type ITask } from '@svar-ui/react-gantt'
import '@svar-ui/react-gantt/all.css'
import { formatISODate, todayISO } from '@/lib/dates'

export interface CompositionGanttProps {
  tasks: ITask[]
  links: ILink[]
  colorStyle: string
  onApiReady: (api: IApi | null) => void
  onOpenChange: (nodeId: string, open: boolean) => void
}

const COLUMNS: IColumnConfig[] = [
  { id: 'text', header: 'Atividade', flexgrow: 1, width: 260 },
  { id: 'start', header: 'Início', width: 104, align: 'center' },
  { id: 'end', header: 'Término', width: 104, align: 'center' },
  { id: 'progress', header: '%', width: 52, align: 'center' },
]

const SCALES = [
  { unit: 'year', step: 1, format: '%Y' },
  { unit: 'month', step: 1, format: '%m/%Y' },
  { unit: 'day', step: 1, format: '%d' },
]

/**
 * Visualização combinada de cronogramas (somente leitura) usando o SVAR.
 * Recebe o dataset já composto pela camada de domínio de composição.
 */
export function CompositionGantt({ tasks, links, colorStyle, onApiReady, onOpenChange }: CompositionGanttProps) {
  const handlersRef = useRef({ onApiReady, onOpenChange })

  useEffect(() => {
    handlersRef.current = { onApiReady, onOpenChange }
  }, [onApiReady, onOpenChange])

  useEffect(() => {
    return () => {
      handlersRef.current.onApiReady(null)
    }
  }, [])

  const handleInit = useCallback((api: IApi) => {
    handlersRef.current.onApiReady(api)
    api.on('open-task', (ev) => {
      if (ev.id != null) handlersRef.current.onOpenChange(String(ev.id), Boolean(ev.mode))
    })
  }, [])

  const highlightTime = useCallback((date: Date) => (formatISODate(date) === todayISO() ? 'cg-today' : ''), [])

  return (
    <div className="cg-gantt-host relative h-full w-full">
      {colorStyle ? <style>{colorStyle}</style> : null}
      <Willow fonts={false}>
        <Gantt
          tasks={tasks}
          links={links}
          columns={COLUMNS}
          scales={SCALES}
          readonly
          durationUnit="day"
          inclusiveEnd
          cellWidth={38}
          cellHeight={34}
          scaleHeight={44}
          zoom
          highlightTime={highlightTime}
          init={handleInit}
        />
      </Willow>
    </div>
  )
}
