import { useMemo, useRef, useState, type FormEvent } from 'react'
import { Dialog as DialogPrimitive } from '@base-ui/react/dialog'
import { CircleAlert } from 'lucide-react'
import { listParentCandidates, type SiblingPosition } from '@/domain/tasks'
import {
  alignDatesToPredecessors,
  detectDependencyDateConflicts,
  groupDependencyCandidates,
  listPredecessorCandidates,
  type DependencyCandidate,
} from '@/domain/dependencies'
import { TASK_PALETTE, isValidTaskColor } from '@/domain/colors'
import type { DependencyRow, TaskRow } from '@/types/domain'
import { formatDateBR, isValidISODate } from '@/lib/dates'
import { DependencyField } from './DependencyField'
import { NameChipField } from './NameChipField'
import { MAX_FIELD_LENGTH, joinNames, splitNames } from '@/domain/labels'

export interface TaskDraft {
  name: string
  description: string
  start_date: string
  end_date: string
  progress: number
  is_milestone: boolean
  /** Atividade que agrupa esta atividade (null = nível raiz). */
  parent_id: string | null
  /** Cor da atividade ( hexadecimal). */
  color: string
  /** Setor da atividade (lista de nomes separados por ponto e vírgula). */
  sector_name: string | null
  /** Responsável pela atividade (lista de nomes separados por ponto e vírgula). */
  responsible_name: string | null
  /** Ids das atividades predecessoras (o campo "Depende de"). */
  predecessorIds: string[]
}

interface TaskDialogProps {
  mode: 'create' | 'edit' | 'view'
  initial: TaskDraft
  parentName?: string | null
  taskHasChildren?: boolean
  /** Lista completa de atividades, usada para escolher a atividade pai. */
  tasks?: TaskRow[]
  /** Id da atividade sendo editada (usado para excluir a própria descendência da lista de pais). */
  taskId?: string | null
  /** Dependências do cronograma (usadas no campo "Depende de"). */
  dependencies?: DependencyRow[]
  /** Número exibido de cada atividade (ordem atual do quadro). */
  numbers?: Map<string, number>
  /** Nomes de setor já cadastrados no cronograma (autocompletar). */
  sectorOptions?: string[]
  /** Nomes de responsável já cadastrados no cronograma (autocompletar). */
  responsibleOptions?: string[]
  onSubmit?: (draft: TaskDraft) => void
  /** Reordena a atividade entre os irmãos (usado no modo de edição). */
  onReorder?: (mode: 'up' | 'down') => void
  /** Posição atual da atividade entre as irmãs (usado no modo de edição). */
  position?: SiblingPosition | null
  onClose: () => void
}

/** Nomes das cores da paleta, na mesma ordem, para o rótulo acessível. */
const COLOR_NAMES = [
  'azul',
  'verde',
  'laranja',
  'vermelho',
  'roxo',
  'ciano',
  'rosa',
  'grafite',
  'amarelo',
  'oliva',
  'pêssego',
  'turquesa',
  'coral',
  'cinza',
] as const

/** Caminho dos SVGs do kit da prancheta, dentro de public/assets. */
const KIT = import.meta.env.BASE_URL + 'assets/prancheta/'

/**
 * Editor de atividade em formato de prancheta.
 *
 * O formulário inteiro é a folha de papel: cabeçalho com lápis, corpo em
 * duas colunas e rodapé com as ações. A lógica (validações, salvamento e
 * dados) continua a mesma; o que muda aqui é apenas o desenho.
 */
export function TaskDialog({
  mode,
  initial,
  parentName,
  taskHasChildren = false,
  tasks = [],
  taskId = null,
  dependencies = [],
  numbers,
  sectorOptions = [],
  responsibleOptions = [],
  position = null,
  onSubmit,
  onReorder,
  onClose,
}: TaskDialogProps) {
  const readOnly = mode === 'view'
  const [name, setName] = useState(initial.name)
  const [description, setDescription] = useState(initial.description)
  const [startDate, setStartDate] = useState(initial.start_date)
  const [endDate, setEndDate] = useState(initial.end_date)
  const [progress, setProgress] = useState(String(initial.progress))
  const [parentId, setParentId] = useState<string | null>(initial.parent_id ?? null)
  const [color, setColor] = useState<string>(initial.color)
  // Setor e responsável são listas de etiquetas (chips).
  const [sectorNames, setSectorNames] = useState<string[]>(() => splitNames(initial.sector_name))
  const [responsibleNames, setResponsibleNames] = useState<string[]>(() => splitNames(initial.responsible_name))
  const [error, setError] = useState<string | null>(null)
  // Predecessoras escolhidas no campo "Depende de".
  const [selectedPredecessors, setSelectedPredecessors] = useState<string[]>(initial.predecessorIds)
  // Ao abrir, o foco vai para o nome da atividade.
  const nameRef = useRef<HTMLInputElement | null>(null)

  /**
   * Marco não é mais editável no formulário: o valor já gravado é preservado
   * e as atividades novas nascem sem marco.
   */
  const isMilestone = mode === 'create' ? false : initial.is_milestone

  // Candidatos a pai: exclui a própria atividade e sua descendência.
  const parentOptions = useMemo(
    () => listParentCandidates(tasks, mode === 'edit' ? taskId : null),
    [tasks, mode, taskId],
  )

  const isSummary = mode === 'edit' && taskHasChildren
  const datesDisabled = readOnly || isSummary

  // Candidatas do campo "Depende de": excluem a própria atividade, seus
  // ancestrais, suas subtarefas e o que criaria um ciclo.
  const candidates = useMemo(() => {
    if (mode !== 'edit' || !taskId) return []
    return listPredecessorCandidates(tasks, dependencies, taskId, numbers ?? new Map())
  }, [dependencies, mode, numbers, taskId, tasks])

  const candidateGroups = useMemo(() => groupDependencyCandidates(candidates), [candidates])

  const candidateMap = useMemo(() => {
    const map = new Map(candidates.map((item) => [item.id, item]))
    // Predecessoras já escolhidas que saíram da lista de candidatas
    // (por exemplo, depois de uma mudança de grupo) continuam visíveis.
    for (const id of selectedPredecessors) {
      if (map.has(id)) continue
      const task = tasks.find((item) => item.id === id)
      if (!task) continue
      map.set(id, {
        id: task.id,
        name: task.name,
        number: numbers?.get(id) ?? null,
        parentId: task.parent_id ?? null,
        parentName: null,
        isMilestone: task.is_milestone,
        start: task.start_date,
      })
    }
    return map
  }, [candidates, numbers, selectedPredecessors, tasks])

  // Conflito de datas: a atividade editada começa antes de uma predecessora.
  const conflicts = useMemo(() => {
    const chosen = selectedPredecessors
      .map((id) => candidateMap.get(id))
      .filter((item): item is DependencyCandidate => Boolean(item))
    return detectDependencyDateConflicts(chosen, startDate)
  }, [candidateMap, selectedPredecessors, startDate])

  /**
   * "Ajustar datas": o início vai para o começo mais tardio entre as
   * predecessoras em conflito, mantendo a duração da atividade.
   */
  function handleAdjustDates() {
    const aligned = alignDatesToPredecessors(startDate, endDate, conflicts)
    setStartDate(aligned.start)
    setEndDate(aligned.end)
  }

  const title =
    mode === 'create' ? (parentName ? 'Nova subtarefa' : 'Nova atividade') : mode === 'edit' ? 'Editar atividade' : 'Detalhes da atividade'

  /** Valor do controle deslizante: o campo numérico manda, limitado a 0..100. */
  const progressValue = useMemo(() => {
    const parsed = Number(progress)
    if (!Number.isFinite(parsed)) return 0
    return Math.min(100, Math.max(0, Math.round(parsed)))
  }, [progress])

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (readOnly || !onSubmit) return
    setError(null)

    const trimmedName = name.trim()
    if (!trimmedName) {
      setError('Informe o nome da atividade.')
      return
    }
    if (trimmedName.length > 300) {
      setError('O nome da atividade deve ter no máximo 300 caracteres.')
      return
    }
    if (
      joinNames(sectorNames).length > MAX_FIELD_LENGTH ||
      joinNames(responsibleNames).length > MAX_FIELD_LENGTH
    ) {
      setError('Os nomes de setor e responsável são longos demais para o banco.')
      return
    }

    const finalStart = startDate
    let finalEnd = endDate
    let finalProgress = progress.trim() === '' ? 0 : Number(progress)

    if (!isSummary) {
      if (!isValidISODate(finalStart)) {
        setError('Informe uma data de início válida.')
        return
      }
      if (isMilestone) {
        finalEnd = finalStart
        finalProgress = 0
      } else {
        if (!isValidISODate(finalEnd)) {
          setError('Informe uma data de término válida.')
          return
        }
        if (finalEnd < finalStart) {
          setError('A data de término não pode ser anterior à data de início.')
          return
        }
        if (!Number.isFinite(finalProgress) || !Number.isInteger(finalProgress) || finalProgress < 0 || finalProgress > 100) {
          setError('O progresso deve ser um número inteiro entre 0 e 100.')
          return
        }
      }
    }

    onSubmit({
      name: trimmedName,
      description: description.trim(),
      start_date: finalStart,
      end_date: finalEnd,
      progress: isSummary ? Math.min(100, Math.max(0, Math.round(Number(progress) || 0))) : finalProgress,
      is_milestone: isSummary ? false : isMilestone,
      parent_id: parentId,
      color: isValidTaskColor(color) ? color : TASK_PALETTE[0],
      // O banco exige NULL ou um texto de 1 a 500 caracteres: vazio viola a
      // restrição e derruba o salvamento da atividade e das dependências.
      sector_name: joinNames(sectorNames) || null,
      responsible_name: joinNames(responsibleNames) || null,
      // O campo "Depende de" só existe na edição da atividade.
      predecessorIds: mode === 'edit' ? selectedPredecessors : [],
    })
  }

  return (
    <DialogPrimitive.Root
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <DialogPrimitive.Portal>
        <DialogPrimitive.Backdrop className="prc-backdrop" />
        <DialogPrimitive.Popup className="prc-popup" initialFocus={readOnly ? undefined : nameRef}>
          <div className="prc-clipboard">
            <div className="prc-clip" aria-hidden="true">
              <img src={KIT + 'prendedor.svg'} alt="" />
            </div>

            <form className="prc-sheet" onSubmit={handleSubmit} noValidate>
              <header className="prc-head">
                <span className="prc-head-icon" aria-hidden="true">
                  <img src={KIT + 'lapis.svg'} alt="" width={24} height={24} />
                </span>
                <DialogPrimitive.Title className="prc-head-title">{title}</DialogPrimitive.Title>
                <DialogPrimitive.Close type="button" className="prc-close" aria-label="Fechar">
                  <img src={KIT + 'fechar.svg'} alt="" width={20} height={20} />
                </DialogPrimitive.Close>
              </header>

              {error ? (
                <div className="prc-error" role="alert">
                  <CircleAlert className="prc-error-icon" aria-hidden="true" />
                  <span>
                    <strong>Verifique os dados.</strong> {error}
                  </span>
                </div>
              ) : null}

              <div className="prc-grid">
                {/* Coluna esquerda: identidade e texto da atividade */}
                <div className="prc-col">
                  <div className="prc-field">
                    <label className="prc-label" htmlFor="task-name">
                      Nome
                    </label>
                    <input
                      id="task-name"
                      ref={nameRef}
                      className="prc-input prc-input-name"
                      value={name}
                      onChange={(event) => setName(event.target.value)}
                      placeholder="Ex.: Levantamento de requisitos"
                      disabled={readOnly}
                      maxLength={300}
                      autoComplete="off"
                      required
                    />
                  </div>

                  <NameChipField
                    id="task-sector"
                    label="Setor"
                    help={'Área que executa a atividade. Escreva o nome e feche com ";".'}
                    value={sectorNames}
                    options={sectorOptions}
                    onChange={setSectorNames}
                    disabled={readOnly}
                    placeholder="Ex.: Engenharia"
                  />

                  <NameChipField
                    id="task-responsible"
                    label="Responsável"
                    help={'Pessoa responsável pela atividade. Escreva o nome e feche com ";".'}
                    value={responsibleNames}
                    options={responsibleOptions}
                    onChange={setResponsibleNames}
                    disabled={readOnly}
                    placeholder="Ex.: Ana Souza"
                  />

                  <div className="prc-field">
                    <label className="prc-label" htmlFor="task-parent">
                      Atividade pai
                    </label>
                    <select
                      id="task-parent"
                      className="prc-select"
                      value={parentId ?? ''}
                      disabled={readOnly}
                      onChange={(event) => setParentId(event.target.value === '' ? null : event.target.value)}
                    >
                      <option value="">Nenhuma (tarefas)</option>
                      {parentOptions.map((option) => (
                        <option key={option.id} value={option.id} disabled={option.isMilestone}>
                          {'— '.repeat(option.depth)}
                          {option.name}
                          {option.isMilestone ? ' (marco)' : ''}
                        </option>
                      ))}
                    </select>
                    <span className="prc-help">
                      Atividades agrupadas viram um resumo, com as subtarefas logo abaixo.
                    </span>
                  </div>

                  {mode === 'edit' && onReorder ? (
                    <div className="prc-row">
                      <button
                        type="button"
                        className="prc-btn"
                        onClick={() => onReorder('up')}
                        disabled={position ? position.current <= 1 : false}
                        title={position && position.current <= 1 ? 'Já é a primeira do grupo' : 'Subir no grupo'}
                      >
                        <img src={KIT + 'subir.svg'} alt="" width={16} height={16} aria-hidden="true" />
                        Subir
                      </button>
                      <button
                        type="button"
                        className="prc-btn"
                        onClick={() => onReorder('down')}
                        disabled={position ? position.current >= position.total : false}
                        title={position && position.current >= position.total ? 'Já é a última do grupo' : 'Descer no grupo'}
                      >
                        <img src={KIT + 'descer.svg'} alt="" width={16} height={16} aria-hidden="true" />
                        Descer
                      </button>
                      {/* A posição entre as irmãs fica ao lado dos botões de
                          ordem: é a mesma informação, sem gastar uma linha. */}
                      {position ? (
                        <span
                          className="prc-position-inline"
                          title="É a posição que define o número exibido no quadro."
                        >
                          <span key={position.current} className="prc-position-value">
                            {position.current}
                          </span>
                          <span className="prc-position-total">de {position.total}</span>
                        </span>
                      ) : null}
                    </div>
                  ) : null}

                  </div>

                {/* Coluna direita: período, dependências, progresso e cor */}
                <div className="prc-col prc-col-right">
                  <div className="prc-field">
                    <span className="prc-label">Período</span>
                    <div className="prc-period">
                      <div className="prc-field">
                        <label className="prc-label prc-label-regular" htmlFor="task-start">
                          Início
                        </label>
                        <input
                          id="task-start"
                          className="prc-input"
                          type="date"
                          value={startDate}
                          onChange={(event) => {
                            const value = event.target.value
                            setStartDate(value)
                            if (isMilestone) setEndDate(value)
                          }}
                          disabled={datesDisabled}
                        />
                      </div>
                      <div className="prc-field">
                        <label className="prc-label prc-label-regular" htmlFor="task-end">
                          Término
                        </label>
                        <input
                          id="task-end"
                          className="prc-input"
                          type="date"
                          value={isMilestone && startDate ? startDate : endDate}
                          onChange={(event) => setEndDate(event.target.value)}
                          disabled={datesDisabled || isMilestone}
                          min={startDate || undefined}
                        />
                      </div>
                    </div>
                    {isSummary ? (
                      <span className="prc-help">Preservado e expandido para abranger as subtarefas.</span>
                    ) : null}
                  </div>

                  {mode === 'edit' ? (
                    <>
                      <DependencyField
                        groups={candidateGroups}
                        candidates={candidateMap}
                        selected={selectedPredecessors}
                        onChange={setSelectedPredecessors}
                        disabled={readOnly}
                      />
                      {conflicts.length > 0 ? (
                        <div className="prc-warning" role="alert">
                          <CircleAlert className="prc-warning-icon" aria-hidden="true" />
                          <div className="prc-warning-body">
                            <p className="prc-warning-title">Esta atividade começa antes da predecessora.</p>
                            <ul className="prc-warning-list">
                              {conflicts.map((conflict) => (
                                <li key={conflict.predecessorId}>
                                  {conflict.predecessorNumber !== null ? conflict.predecessorNumber + ' · ' : ''}
                                  {conflict.predecessorName} começa em {formatDateBR(conflict.predecessorStart)}.
                                </li>
                              ))}
                            </ul>
                            <button type="button" className="prc-btn prc-btn-small" onClick={handleAdjustDates}>
                              Ajustar datas
                            </button>
                          </div>
                        </div>
                      ) : null}
                    </>
                  ) : null}

                  <div className="prc-field">
                    <label className="prc-label" htmlFor="task-progress">
                      Progresso (%)
                    </label>
                    <div className="prc-progress">
                      <input
                        className="prc-range"
                        type="range"
                        aria-label="Progresso"
                        min={0}
                        max={100}
                        step={1}
                        value={isMilestone ? 0 : progressValue}
                        disabled={readOnly || isMilestone}
                        onChange={(event) => setProgress(String(Number(event.target.value)))}
                      />
                      <input
                        id="task-progress"
                        className="prc-input prc-progress-number"
                        type="number"
                        min={0}
                        max={100}
                        step={1}
                        value={isMilestone ? '0' : progress}
                        disabled={readOnly || isMilestone}
                        onChange={(event) => setProgress(event.target.value)}
                      />
                    </div>
                  </div>

                  {/* Só a atividade de raiz escolhe a cor: a subtarefa usa o tom
                      claro da cor da atividade, e o seletor não faria nada. */}
                  {parentId === null ? (
                    <div className="prc-field">
                      <span className="prc-label">Cor da atividade</span>
                      <div className="prc-swatches">
                        {TASK_PALETTE.map((swatch, index) => (
                          <button
                            key={swatch}
                            type="button"
                            className="prc-swatch"
                            style={{ backgroundColor: swatch }}
                            onClick={() => setColor(swatch)}
                            disabled={readOnly}
                            aria-label={'Cor ' + (COLOR_NAMES[index] ?? swatch)}
                            aria-pressed={color === swatch}
                          />
                        ))}
                      </div>
                      <span className="prc-help">
                        A cor pertence à tarefa; as subtarefas usam o tom claro dela.
                      </span>
                    </div>
                  ) : (
                    <div className="prc-field">
                      <span className="prc-label">Cor da atividade</span>
                      <p className="prc-note">
                        Esta é uma subtarefa: a cor vem da atividade pai, no tom claro dela.
                      </p>
                    </div>
                  )}
                </div>

                {/* Descrição: faixa de largura total no rodapé do corpo. */}
                <div className="prc-field prc-field-grow prc-field-full">
                  <label className="prc-label" htmlFor="task-description">
                    Descrição
                  </label>
                  <textarea
                    id="task-description"
                    className="prc-textarea"
                    value={description}
                    onChange={(event) => setDescription(event.target.value)}
                    placeholder="Detalhes, entregáveis, observações..."
                    disabled={readOnly}
                  />
                </div>
              </div>

              <footer className="prc-foot">
                <button type="button" className="prc-btn" onClick={onClose}>
                  {readOnly ? 'Fechar' : 'Cancelar'}
                </button>
                {readOnly ? null : (
                  <button type="submit" className="prc-btn prc-btn-primary">
                    {mode === 'create' ? 'Criar atividade' : 'Salvar alterações'}
                  </button>
                )}
              </footer>
            </form>
          </div>
        </DialogPrimitive.Popup>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}
