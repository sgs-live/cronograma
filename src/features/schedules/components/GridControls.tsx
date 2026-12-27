import { CalendarDays, Columns3, Rows3, Sun } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

export interface GridControlsProps {
  /** Linhas horizontais: a linha que atravessa a faixa de cada atividade. */
  showRowLines: boolean
  onRowLinesChange: (next: boolean) => void
  /** Linhas verticais: os separadores de mes da linha do tempo. */
  showColumnLines: boolean
  onColumnLinesChange: (next: boolean) => void
  /** Divisorias das semanas: valem apenas com as linhas verticais ligadas. */
  showWeekLines: boolean
  onWeekLinesChange: (next: boolean) => void
  /** Linha do dia atual: a marca que atravessa o grafico na data de hoje. */
  showTodayLine: boolean
  onTodayLineChange: (next: boolean) => void
}

/**
 * Conjunto de botoes da grade do grafico: linhas horizontais, linhas
 * verticais (meses), semanas e a linha do dia atual. As semanas dependem
 * das verticais — sem elas
 * nao ha como separar as semanas, e o botao das semanas e desabilitado. Por
 * isso, desligar as verticais desliga as semanas junto.
 *
 * O estado fica no proprio botao: **ligado** = botao preenchido (a cor de
 * destaque do aplicativo) com o icone escuro; **desligado** = botao liso, so
 * com o contorno e o icone apagado. Sem essa diferenca de fundo, os botoes
 * desligados e ligados ficavam com a mesma aparencia — e o conjunto inteiro
 * parecia desligado mesmo com tudo ligado.
 */
export function GridControls(props: GridControlsProps) {
  return (
    <div className="flex items-center gap-1.5">
      <span className="mr-1 hidden text-xs text-muted-foreground sm:inline">Grade</span>
      <Button
        size="icon-sm"
        variant={props.showRowLines ? 'default' : 'outline'}
        aria-pressed={props.showRowLines}
        className={cn(!props.showRowLines && 'text-muted-foreground')}
        title={
          props.showRowLines
            ? 'Ocultar as linhas horizontais (uma por atividade)'
            : 'Mostrar as linhas horizontais (uma por atividade)'
        }
        aria-label="Linhas horizontais"
        onClick={() => props.onRowLinesChange(!props.showRowLines)}
      >
        <Rows3 aria-hidden="true" />
      </Button>
      <Button
        size="icon-sm"
        variant={props.showColumnLines ? 'default' : 'outline'}
        aria-pressed={props.showColumnLines}
        className={cn(!props.showColumnLines && 'text-muted-foreground')}
        title={
          props.showColumnLines
            ? 'Ocultar as linhas verticais (separadores de mes)'
            : 'Mostrar as linhas verticais (separadores de mes)'
        }
        aria-label="Linhas verticais"
        onClick={() => {
          const next = !props.showColumnLines
          props.onColumnLinesChange(next)
          // Sem as linhas verticais nao ha como separar as semanas.
          if (!next) props.onWeekLinesChange(false)
        }}
      >
        <Columns3 aria-hidden="true" />
      </Button>
      <Button
        size="icon-sm"
        variant={props.showWeekLines ? 'default' : 'outline'}
        aria-pressed={props.showWeekLines}
        disabled={!props.showColumnLines}
        className={cn(!props.showWeekLines && 'text-muted-foreground')}
        title={
          !props.showColumnLines
            ? 'Ative as linhas verticais para separar as semanas'
            : props.showWeekLines
              ? 'Ocultar as linhas das semanas (divisorias dentro do mes)'
              : 'Mostrar as linhas das semanas (divisorias dentro do mes)'
        }
        aria-label="Linhas das semanas"
        onClick={() => props.onWeekLinesChange(!props.showWeekLines)}
      >
        <CalendarDays aria-hidden="true" />
      </Button>
      <Button
        size="icon-sm"
        variant={props.showTodayLine ? 'default' : 'outline'}
        aria-pressed={props.showTodayLine}
        className={cn(!props.showTodayLine && 'text-muted-foreground')}
        title={
          props.showTodayLine
            ? 'Ocultar a linha do dia atual'
            : 'Mostrar a linha do dia atual'
        }
        aria-label="Linha do dia atual"
        onClick={() => props.onTodayLineChange(!props.showTodayLine)}
      >
        <Sun aria-hidden="true" />
      </Button>
    </div>
  )
}
