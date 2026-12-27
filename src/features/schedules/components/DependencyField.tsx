import { useEffect, useMemo, useRef, useState } from 'react'
import { X } from 'lucide-react'
import type { DependencyCandidate, DependencyCandidateGroup } from '@/domain/dependencies'

interface DependencyFieldProps {
  /** Opções agrupadas por atividade pai. */
  groups: DependencyCandidateGroup[]
  /** Todas as candidatas (para montar as etiquetas). */
  candidates: Map<string, DependencyCandidate>
  /** Ids das predecessoras escolhidas. */
  selected: string[]
  onChange: (next: string[]) => void
  disabled?: boolean
}

/**
 * Campo "Depende de": autocompletar com seleção múltipla.
 *
 * As opções vêm agrupadas por atividade pai e podem ser filtradas pelo
 * número exibido ou pelo nome da atividade. Cada escolha vira uma etiqueta
 * removível.
 */
export function DependencyField({
  groups,
  candidates,
  selected,
  onChange,
  disabled = false,
}: DependencyFieldProps) {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [activeId, setActiveId] = useState<string | null>(null)
  const rootRef = useRef<HTMLDivElement | null>(null)
  const inputRef = useRef<HTMLInputElement | null>(null)

  const selectedSet = useMemo(() => new Set(selected), [selected])

  // Filtro: pelo número exibido ou pelo nome da atividade.
  const filtered = useMemo(() => {
    const text = query.trim().toLowerCase()
    const result: DependencyCandidateGroup[] = []
    for (const group of groups) {
      const items = group.items.filter((item) => {
        if (selectedSet.has(item.id)) return false
        if (!text) return true
        if (item.number !== null && String(item.number) === text) return true
        return item.name.toLowerCase().includes(text)
      })
      if (items.length > 0) result.push({ ...group, items })
    }
    return result
  }, [groups, query, selectedSet])

  const options = useMemo(() => filtered.flatMap((group) => group.items), [filtered])

  // Depois de escolher ou remover uma atividade, o foco volta para a busca.
  const selectedKey = selected.join('|')
  useEffect(() => {
    if (!open) return
    inputRef.current?.focus()
  }, [open, selectedKey])

  // Fecha a lista quando o clique acontece fora do campo.
  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: MouseEvent) => {
      const root = rootRef.current
      if (!root) return
      if (event.target instanceof Node && root.contains(event.target)) return
      setOpen(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    return () => document.removeEventListener('mousedown', onPointerDown)
  }, [open])

  function add(id: string) {
    if (selectedSet.has(id)) return
    onChange([...selected, id])
    setQuery('')
    setActiveId(null)
  }

  function remove(id: string) {
    onChange(selected.filter((item) => item !== id))
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      if (!open) {
        setOpen(true)
        return
      }
      if (options.length === 0) return
      const current = options.findIndex((item) => item.id === activeId)
      const next =
        event.key === 'ArrowDown'
          ? Math.min(current + 1, options.length - 1)
          : Math.max(current - 1, 0)
      setActiveId(options[next === -1 ? 0 : next].id)
      return
    }
    if (event.key === 'Enter') {
      if (!open || !activeId) return
      event.preventDefault()
      add(activeId)
      return
    }
    if (event.key === 'Escape') {
      if (!open) return
      // Com a lista aberta, o Esc fecha a lista (e não o modal).
      event.preventDefault()
      event.stopPropagation()
      setOpen(false)
      return
    }
    if (event.key === 'Backspace' && query === '' && selected.length > 0) {
      remove(selected[selected.length - 1])
    }
  }

  return (
    <div className="prc-field" ref={rootRef}>
      <span className="prc-label" id="task-depends-label">
        Depende de
      </span>
      <div className="prc-dep">
        <div className="prc-dep-control" onClick={() => inputRef.current?.focus()}>
          {selected.map((id) => {
            const item = candidates.get(id)
            if (!item) return null
            return (
              <span key={id} className="prc-dep-chip">
                {item.number !== null ? <span className="prc-dep-chip-number">{item.number}</span> : null}
                <span className="prc-dep-chip-name">{item.name}</span>
                <button
                  type="button"
                  className="prc-dep-chip-remove"
                  aria-label={`Remover a dependência de ${item.name}`}
                  onClick={(event) => {
                    event.stopPropagation()
                    remove(id)
                  }}
                >
                  <X aria-hidden="true" />
                </button>
              </span>
            )
          })}
          <input
            ref={inputRef}
            className="prc-dep-input"
            value={query}
            disabled={disabled}
            placeholder={selected.length > 0 ? 'Buscar por número ou nome' : 'Nenhuma dependência'}
            onChange={(event) => {
              setQuery(event.target.value)
              setOpen(true)
              setActiveId(null)
            }}
            onFocus={() => setOpen(true)}
            onKeyDown={handleKeyDown}
            role="combobox"
            aria-expanded={open}
            aria-controls="prc-dep-list"
            aria-labelledby="task-depends-label"
            aria-autocomplete="list"
            autoComplete="off"
          />
        </div>

        {open ? (
          <div className="prc-dep-popup" id="prc-dep-list" role="listbox" aria-multiselectable="true">
            {options.length === 0 ? (
              <p className="prc-dep-empty">Nenhuma atividade encontrada.</p>
            ) : (
              filtered.map((group) => (
                <div key={group.id} role="group" aria-label={group.label}>
                  <p className="prc-dep-group">{group.label}</p>
                  {group.items.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      role="option"
                      aria-selected={false}
                      className={
                        'prc-dep-option' + (item.id === activeId ? ' prc-dep-option-active' : '')
                      }
                      onMouseEnter={() => setActiveId(item.id)}
                      onClick={() => add(item.id)}
                    >
                      {item.number !== null ? (
                        <span className="prc-dep-option-number">{item.number}</span>
                      ) : null}
                      <span className="prc-dep-option-name">{item.name}</span>
                    </button>
                  ))}
                </div>
              ))
            )}
          </div>
        ) : null}
      </div>
      <span className="prc-help">Atividades que precisam terminar antes desta.</span>
    </div>
  )
}
