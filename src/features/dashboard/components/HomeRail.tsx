import { ChartGantt, Combine, Layers, Plus, Users } from 'lucide-react'
import type { HomeView } from '../domain/home'

interface HomeRailProps {
  view: HomeView
  onViewChange: (view: HomeView) => void
  onCreateProject: () => void
  onCreateComposition: () => void
}

const VIEW_ITEMS = [
  { view: 'projects', label: 'Cronogramas', Icon: ChartGantt },
  { view: 'compositions', label: 'Composições', Icon: Layers },
  { view: 'shared', label: 'Compartilhados comigo', Icon: Users },
] as const

/**
 * Rail de 80 px: troca a vista da tela e concentra as ações de criação.
 *
 * O menu do usuário foi para a navbar; aqui ficam só as três vistas e os dois
 * botões de criação.
 */
export function HomeRail({
  view,
  onViewChange,
  onCreateProject,
  onCreateComposition,
}: HomeRailProps) {
  return (
    <nav className="bm-rail" aria-label="Navegação principal">
      <div className="bm-rail-top">
        <div className="bm-rail-slot" aria-hidden="true" />
        {VIEW_ITEMS.map(({ view: itemView, label, Icon }) => (
          <button
            key={itemView}
            type="button"
            className="bm-rail-item"
            aria-current={itemView === view}
            aria-label={label}
            title={label}
            onClick={() => onViewChange(itemView)}
          >
            <Icon aria-hidden="true" />
          </button>
        ))}
        <div className="bm-rail-sep" aria-hidden="true">
          <span />
        </div>
        <button
          type="button"
          className="bm-rail-item"
          aria-label="Novo cronograma"
          title="Novo cronograma"
          onClick={onCreateProject}
        >
          <Plus aria-hidden="true" />
        </button>
        <button
          type="button"
          className="bm-rail-item"
          aria-label="Nova composição"
          title="Nova composição"
          onClick={onCreateComposition}
        >
          <Combine aria-hidden="true" />
        </button>
      </div>
    </nav>
  )
}
