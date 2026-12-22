import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * Modo de tela cheia do gráfico.
 *
 * Reproduz a experiência do F11: o elemento do gráfico ocupa a viewport inteira
 * e, quando o navegador permite, a Fullscreen API também esconde os controles
 * do navegador. Se a API for negada, o overlay fixo mantém o efeito visual.
 *
 * O estado visual é a fonte da verdade: sair com Esc (nativo ou do teclado)
 * sempre devolve a tela ao normal.
 */
export function useChartFullscreen() {
  const [isFullscreen, setIsFullscreen] = useState(false)
  const containerRef = useRef<HTMLDivElement | null>(null)

  const enter = useCallback(() => {
    setIsFullscreen(true)
    const element = containerRef.current
    if (!element || document.fullscreenElement) return
    if (typeof element.requestFullscreen !== 'function') return
    // A API exige um gesto do usuário: a chamada acontece no mesmo clique.
    try {
      void element.requestFullscreen().catch(() => {
        // Navegador recusou a tela cheia nativa: o overlay fixo cobre a necessidade.
      })
    } catch {
      // Idem: sem tela cheia nativa, segue apenas o modo visual.
    }
  }, [])

  const exit = useCallback(() => {
    setIsFullscreen(false)
    if (document.fullscreenElement && typeof document.exitFullscreen === 'function') {
      try {
        void document.exitFullscreen().catch(() => {})
      } catch {
        // Ignorado: o estado visual já foi resetado.
      }
    }
  }, [])

  // Esc do navegador encerra a tela cheia nativa: o modo visual acompanha.
  useEffect(() => {
    const handleChange = () => {
      if (!document.fullscreenElement) setIsFullscreen(false)
    }
    document.addEventListener('fullscreenchange', handleChange)
    return () => document.removeEventListener('fullscreenchange', handleChange)
  }, [])

  // Esc quando a tela cheia nativa não está ativa (overlay apenas com CSS).
  useEffect(() => {
    if (!isFullscreen) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') exit()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [exit, isFullscreen])

  return { isFullscreen, containerRef, enter, exit }
}
