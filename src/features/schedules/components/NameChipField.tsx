import { useEffect, useMemo, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { MAX_NAMES, MAX_NAME_LENGTH, hasName, labelKey } from '@/domain/labels'

export interface NameChipFieldProps {
  /** Id do controle (o rótulo do formulário aponta para ele). */
  id: string
  /** Rótulo do campo. */
  label: string
  /** Ajuda exibida abaixo do campo. */
  help?: string
  /** Etiquetas já escolhidas. */
  value: string[]
  /** Nomes já cadastrados no cronograma (lista do autocompletar). */
  options: string[]
  onChange: (next: string[]) => void
  disabled?: boolean
  /** Texto do campo quando está vazio. */
  placeholder?: string
}

/**
 * Campo de nomes com etiquetas (Setor e Responsável).
 *
 * O campo funciona como o "Depende de": as etiquetas ficam no controle e a
 * busca lista os nomes já cadastrados no cronograma. A diferença é o
 * cadastro: um nome novo é criado no próprio campo, bastando digitar o
 * nome e fechar com ponto e vírgula — o texto vira etiqueta na hora.
 * O Enter faz o mesmo.
 */
export function NameChipField({
  id,
  label,
  help,
  value,
  options,
  onChange,
  disabled = false,
  placeholder,
}: NameChipFieldProps) {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const rootRef = useRef<HTMLDivElement | null>(null)
  const inputRef = useRef<HTMLInputElement | null>(null)

  const chosenKeys = useMemo(() => new Set(value.map(labelKey)), [value])

  // A lista mostra os nomes cadastrados que ainda não são etiquetas.
  const filtered = useMemo(() => {
    const text = labelKey(query)
    return options.filter((name) => {
      if (chosenKeys.has(labelKey(name))) return false
      if (!text) return true
      return labelKey(name).includes(text)
    })
  }, [chosenKeys, options, query])

  // Depois de escolher ou remover um nome, o foco volta para a busca.
  const valueKey = value.join('|')
  useEffect(() => {
    if (!open) return
    inputRef.current?.focus()
  }, [open, valueKey])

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

  /** Acrescenta um nome às etiquetas. Devolve falso quando o nome não vale. */
  function addName(name: string): boolean {
    const trimmed = name.trim()
    if (trimmed === '') return true
    if (trimmed.length > MAX_NAME_LENGTH) {
      setError('O nome deve ter no máximo ' + MAX_NAME_LENGTH + ' caracteres.')
      return false
    }
    if (value.length >= MAX_NAMES) {
      setError('Cada campo aceita no máximo ' + MAX_NAMES + ' nomes.')
      return false
    }
    // Nome repetido não vira etiqueta de novo.
    if (!hasName(value, trimmed)) onChange([...value, trimmed])
    setError(null)
    return true
  }

  function removeName(name: string) {
    onChange(value.filter((item) => labelKey(item) !== labelKey(name)))
    setError(null)
  }

  function handleInputChange(event: React.ChangeEvent<HTMLInputElement>) {
    const text = event.target.value
    const parts = text.split(';')
    // O ponto e vírgula fecha o nome: o que vem antes vira etiqueta e o
    // que vem depois continua sendo digitado.
    if (parts.length > 1) {
      const head = parts[0]
      const tail = parts.slice(1).join(';')
      if (head.trim() === '') {
        setQuery(tail)
        return
      }
      if (addName(head)) {
        setQuery(tail)
        return
      }
      setQuery(text)
      return
    }
    setQuery(text)
    setActiveIndex(0)
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === ';') {
      // O ";" fecha o nome em vez de ser digitado.
      event.preventDefault()
      if (addName(query)) setQuery('')
      setOpen(false)
      return
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      if (!open) {
        setOpen(true)
        return
      }
      if (filtered.length === 0) return
      const next =
        event.key === 'ArrowDown'
          ? Math.min(activeIndex + 1, filtered.length - 1)
          : Math.max(activeIndex - 1, 0)
      setActiveIndex(next)
      return
    }
    if (event.key === 'Enter') {
      // O Enter fecha o nome digitado; com a lista aberta, escolhe a opção
      // em destaque. Nos dois casos o formulário não é enviado.
      event.preventDefault()
      if (open && filtered.length > 0 && query.trim() === '') {
        const option = filtered[activeIndex]
        if (option) {
          addName(option)
          setQuery('')
          setActiveIndex(0)
        }
        return
      }
      if (addName(query)) setQuery('')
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
    if (event.key === 'Backspace' && query === '' && value.length > 0) {
      removeName(value[value.length - 1])
    }
  }

  return (
    <div className="prc-field" ref={rootRef}>
      <label className="prc-label" htmlFor={id}>
        {label}
      </label>
      <div className="prc-tag">
        <div className="prc-tag-control" onClick={() => inputRef.current?.focus()}>
          {value.map((name) => (
            <span key={labelKey(name)} className="prc-tag-chip">
              <span className="prc-tag-chip-name">{name}</span>
              {disabled ? null : (
                <button
                  type="button"
                  className="prc-tag-chip-remove"
                  aria-label={'Remover ' + name + ' de ' + label}
                  onClick={(event) => {
                    event.stopPropagation()
                    removeName(name)
                  }}
                >
                  <X aria-hidden="true" />
                </button>
              )}
            </span>
          ))}
          <input
            id={id}
            ref={inputRef}
            className="prc-tag-input"
            value={query}
            disabled={disabled}
            placeholder={value.length > 0 ? 'Mais um nome' : placeholder}
            onChange={handleInputChange}
            onFocus={() => setOpen(true)}
            onKeyDown={handleKeyDown}
            role="combobox"
            aria-expanded={open}
            aria-controls={id + '-list'}
            aria-autocomplete="list"
            autoComplete="off"
          />
        </div>

        {open && !disabled ? (
          <div className="prc-tag-popup" id={id + '-list'} role="listbox" aria-multiselectable="true">
            {filtered.length === 0 ? (
              <p className="prc-tag-empty">
                {options.length === 0
                  ? 'Nenhum nome cadastrado ainda. Digite um nome e feche com ";".'
                  : 'Nenhum nome encontrado. Digite um nome novo e feche com ";".'}
              </p>
            ) : (
              filtered.map((name, index) => (
                <button
                  key={labelKey(name)}
                  type="button"
                  role="option"
                  aria-selected={false}
                  className={'prc-tag-option' + (index === activeIndex ? ' prc-tag-option-active' : '')}
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={() => {
                    addName(name)
                    setQuery('')
                    setActiveIndex(0)
                  }}
                >
                  <span className="prc-tag-option-name">{name}</span>
                </button>
              ))
            )}
          </div>
        ) : null}
      </div>
      {error ? <span className="prc-tag-error">{error}</span> : <span className="prc-help">{help}</span>}
    </div>
  )
}
