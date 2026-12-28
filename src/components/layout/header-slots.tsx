import { createContext, useContext, useMemo, useState, type ReactNode } from 'react'

/**
 * Conteúdo que uma página pode injetar no cabeçalho do aplicativo.
 *
 * O editor de cronograma não tem linha própria: o nome do cronograma, os
 * dados e as ações sobem para o cabeçalho do quadro (o mesmo das demais
 * telas, que apenas não preenchem nenhum slot).
 */
export interface HeaderSlots {
  /** Antes do ícone do aplicativo: a seta de voltar. */
  beforeBrand?: ReactNode
  /**
   * No lugar da marca do aplicativo: o nome do cronograma em edição, que
   * passa a ser o título da linha.
   */
  replaceBrand?: ReactNode
  /** Antes do menu do usuário: os dados e as ações do cronograma. */
  beforeUser?: ReactNode
  /** Sob o nome do usuário: o papel de quem está logado (ex.: "Proprietário"). */
  underUserName?: ReactNode
}

interface HeaderSlotsValue {
  slots: HeaderSlots
  setSlots: (next: HeaderSlots) => void
}

const HeaderSlotsContext = createContext<HeaderSlotsValue | null>(null)

/** Fornece os slots do cabeçalho para as telas dentro do quadro. */
export function HeaderSlotsProvider({ children }: { children: ReactNode }) {
  const [slots, setSlots] = useState<HeaderSlots>({})
  const value = useMemo(() => ({ slots, setSlots }), [slots])
  return <HeaderSlotsContext.Provider value={value}>{children}</HeaderSlotsContext.Provider>
}

/** Permite a tela preencher o cabeçalho do quadro. */
export function useHeaderSlots(): HeaderSlotsValue {
  const value = useContext(HeaderSlotsContext)
  if (!value) throw new Error('useHeaderSlots precisa estar dentro de HeaderSlotsProvider')
  return value
}
