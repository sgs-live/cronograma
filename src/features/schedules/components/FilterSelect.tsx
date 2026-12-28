import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { labelKey } from '@/domain/labels'

export interface FilterSelectProps {
  /** Rótulo do filtro ("Setor", "Responsável"). */
  label: string
  /** Ícone do botão. */
  icon: ReactNode
  /** Nomes disponíveis (já recortados pela escolha do outro filtro). */
  options: string[]
  /** Nomes marcados. */
  selected: string[]
  onChange: (next: string[]) => void
}

/**
 * Select de filtro da linha de controles do cronograma.
 *
 * O filtro aceita vários nomes ao mesmo tempo: a lista traz caixas de
 * seleção e o botão mostra quantos estão marcados. A lista fecha ao clicar
 * fora ou apertar Esc.
 */
export function FilterSelect({ label, icon, options, selected, onChange }: FilterSelectProps) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement | null>(null)

  const selectedKeys = new Set(selected.map(labelKey))
  const count = selected.length

  // Fecha a lista ao clicar fora dela ou ao apertar Esc.
  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: MouseEvent) => {
      const root = rootRef.current
      if (!root) return
      if (event.target instanceof Node && root.contains(event.target)) return
      setOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      setOpen(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  function toggle(name: string) {
    if (selectedKeys.has(labelKey(name))) {
      onChange(selected.filter((item) => labelKey(item) !== labelKey(name)))
      return
    }
    onChange([...selected, name])
  }

  return (
    <div className="relative" ref={rootRef}>
      <Button
        size="sm"
        variant={count > 0 ? 'secondary' : 'outline'}
        aria-expanded={open}
        aria-haspopup="true"
        title={'Filtrar por ' + label.toLowerCase()}
        onClick={() => setOpen((prev) => !prev)}
      >
        {icon}
        <span className="hidden xl:inline">{label}</span>
        {count > 0 ? (
          <span className="ml-0.5 rounded-full bg-primary px-1.5 py-0.5 text-[0.65rem] font-bold leading-none text-primary-foreground">
            {count}
          </span>
        ) : null}
      </Button>

      {open ? (
        <div
          role="group"
          aria-label={'Filtrar por ' + label}
          className="absolute left-0 top-full z-50 mt-1 max-h-72 w-60 overflow-y-auto rounded-lg border border-border bg-popover p-1 text-popover-foreground shadow-lg"
        >
          {options.length === 0 ? (
            <p className="px-2 py-1.5 text-xs text-muted-foreground">
              Nenhum nome cadastrado neste cronograma.
            </p>
          ) : (
            options.map((name) => (
              <label
                key={labelKey(name)}
                className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-muted focus-within:bg-muted"
              >
                <input
                  type="checkbox"
                  className="size-3.5 shrink-0 accent-primary"
                  checked={selectedKeys.has(labelKey(name))}
                  onChange={() => toggle(name)}
                />
                <span className="truncate">{name}</span>
              </label>
            ))
          )}
        </div>
      ) : null}
    </div>
  )
}