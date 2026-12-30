import { useState, type ReactNode } from 'react'

interface HomeCardTab {
  key: string
  label: string
  icon: ReactNode
}

interface HomeCardProps {
  tabs: HomeCardTab[]
  panels: Record<string, ReactNode>
  icon: ReactNode
  name: string
  subtitle: string
  description?: string
  actions: ReactNode
}

/**
 * Casca do card: abas no topo, identidade e o painel da aba ativa.
 * A identidade fica sempre visível; só o corpo troca de aba.
 */
export function HomeCard({ tabs, panels, icon, name, subtitle, description, actions }: HomeCardProps) {
  const [activeTab, setActiveTab] = useState(tabs[0]?.key ?? '')

  return (
    <article className="bm-card">
      <div className="bm-card-accent" aria-hidden="true" />
      <div className="bm-card-tabs" role="tablist">
        {tabs.map((tab) => (
          <button
            key={tab.key}
            type="button"
            role="tab"
            className="bm-card-tab"
            aria-selected={tab.key === activeTab}
            onClick={() => setActiveTab(tab.key)}
          >
            {tab.icon}
            {tab.label}
          </button>
        ))}
      </div>
      <div className="bm-card-body">
        <div className="bm-identity">
          <div className="bm-identity-icon" aria-hidden="true">
            {icon}
          </div>
          <div className="bm-identity-text">
            <h2 className="bm-identity-name" title={description && description.length > 0 ? description : name}>
              {name}
            </h2>
            <p className="bm-identity-sub">{subtitle}</p>
          </div>
        </div>

        {tabs.map((tab) => (
          <div key={tab.key} role="tabpanel" hidden={tab.key !== activeTab}>
            {panels[tab.key]}
          </div>
        ))}

        {actions}
      </div>
    </article>
  )
}
