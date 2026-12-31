/**
 * Marca do Gantty.
 *
 * O símbolo é servido a partir de `public/`, então o caminho precisa respeitar
 * o `base` do Vite: no GitHub Pages o app é publicado em /gantty/.
 */
export const BRAND = {
  name: 'Gantty',
  tagline: 'Todos os seus projetos na mesma linha do tempo.',
  description: 'Planeje atividades, acompanhe o progresso e compare cronogramas.',
  icon: import.meta.env.BASE_URL + 'icon.svg',
} as const
