import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Calendar, Copy, Hash, History, Info, Layers, ListTree, Lock, Play, Share2, Trash2, User } from 'lucide-react'
import { buildTimelineRows } from '@/domain/timeline'
import { formatDateTimeBR, todayISO } from '@/lib/dates'
import type { CompositionWithOwner, ProjectRole, TaskRow } from '@/types/domain'
import {
  buildActivityGroups,
  formatPeriod,
  ROLE_LABEL,
  ROLE_TONE,
  scheduleProgress,
  scheduleRange,
  timelineLine,
  type TimelineLine,
} from '../domain/home'
import { CardMeta } from './CardMeta'
import { HomeCard } from './HomeCard'
import { MiniTimeline } from './MiniTimeline'

interface CompositionCardProps {
  composition: CompositionWithOwner
  role: ProjectRole
  /** Atividades de cada cronograma membro, por id. */
  tasksByProject: Map<string, TaskRow[]>
  onShare: () => void
  onDelete: () => void
}

interface Member {
  link: CompositionWithOwner['composition_projects'][number]
  name: string
  color: string
  start: string | null
  end: string | null
  progress: number
  /** Atividades do cronograma membro. */
  activities: TimelineLine[]
}

/** Card de composição: os cronogramas membros entram como abas. */
export function CompositionCard({
  composition,
  role,
  tasksByProject,
  onShare,
  onDelete,
}: CompositionCardProps) {
  const navigate = useNavigate()
  const isOwner = role === 'owner'
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set())
  const today = todayISO()

  const members = useMemo<Member[]>(
    () =>
      composition.composition_projects.map((link) => {
        const tasks = tasksByProject.get(link.project_id) ?? []
        const rows = buildTimelineRows(tasks)
        const groups = buildActivityGroups(rows)
        const range = scheduleRange(tasks)
        return {
          link,
          name: link.project?.name ?? 'Cronograma removido',
          color: link.color ?? '#64748b',
          start: range.start,
          end: range.end,
          progress: scheduleProgress(tasks),
          activities: groups.map((entry) => timelineLine(entry.group, true)),
        }
      }),
    [composition, tasksByProject],
  )

  const range = useMemo(() => {
    let start: string | null = null
    let end: string | null = null
    for (const member of members) {
      if (member.start && (!start || member.start < start)) start = member.start
      if (member.end && (!end || member.end > end)) end = member.end
    }
    return { start, end }
  }, [members])

  const lines = useMemo<TimelineLine[]>(
    () =>
      members.map((member) => ({
        id: member.link.id,
        name: member.name,
        color: member.color,
        start: member.start,
        end: member.end,
        progress: member.progress,
        labels: [],
        isMilestone: false,
        isGroup: true,
      })),
    [members],
  )

  const visibleLines = useMemo<TimelineLine[]>(() => {
    const result: TimelineLine[] = []
    for (const member of members) {
      result.push({
        id: member.link.id,
        name: member.name,
        color: member.color,
        start: member.start,
        end: member.end,
        progress: member.progress,
        labels: [],
        isMilestone: false,
        isGroup: true,
      })
      if (!expanded.has(member.link.id)) continue
      for (const activity of member.activities) result.push(activity)
    }
    return result
  }, [members, expanded])

  function handleToggle(id: string) {
    setExpanded((previous) => {
      const next = new Set(previous)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const subtitle = members.length + ' cronogramas · ' + formatPeriod(range.start, range.end)

  return (
    <HomeCard
      icon={<Layers />}
      name={composition.name}
      subtitle={subtitle}
      description={composition.description}
      tabs={[
        { key: 'profile', label: 'Perfil', icon: <Info /> },
        { key: 'members', label: 'Cronogramas', icon: <ListTree /> },
        { key: 'timeline', label: 'Linha do tempo', icon: <History /> },
      ]}
      panels={{
        profile: (
          <CardMeta
            rows={[
              { icon: Hash, label: 'ID', value: composition.id.slice(0, 8) },
              { icon: Calendar, label: 'Criado', value: formatDateTimeBR(composition.created_at) },
              { icon: User, label: 'Responsável', value: composition.owner?.display_name ?? '—' },
              { icon: Layers, label: 'Cronogramas', value: String(members.length) },
              { icon: Lock, label: 'Permissão', value: ROLE_LABEL[role], tone: ROLE_TONE[role] },
            ]}
          />
        ),
        members: (
          <div className="bm-tree">
            {members.map((member) => (
              <div className="bm-row bm-row--group" key={member.link.id}>
                <button
                  type="button"
                  className={expanded.has(member.link.id) ? 'bm-toggle' : 'bm-toggle is-closed'}
                  aria-expanded={expanded.has(member.link.id)}
                  aria-label={'Abrir as atividades de ' + member.name}
                  title={expanded.has(member.link.id) ? 'Recolher as atividades' : 'Abrir as atividades'}
                  onClick={() => handleToggle(member.link.id)}
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="m6 9 6 6 6-6" />
                  </svg>
                </button>
                <span className="bm-dot" style={{ background: member.color }} aria-hidden="true" />
                <span className="bm-row-main">
                  <span className="bm-name" title={member.name}>
                    {member.name}
                  </span>
                </span>
                <span className="bm-row-side">
                  <span className="bm-period">{formatPeriod(member.start, member.end)}</span>
                  <span className="bm-prog">
                    <span className="bm-prog-track">
                      <span
                        className="bm-prog-fill"
                        style={{ width: member.progress + '%', background: member.color }}
                      />
                    </span>
                    <span className="bm-prog-value">{member.progress}%</span>
                  </span>
                </span>
              </div>
            ))}
            {members.length === 0 ? (
              <p className="bm-panel-empty">Nenhum cronograma nesta composição.</p>
            ) : null}
          </div>
        ),
        timeline: <MiniTimeline lines={lines} visibleLines={visibleLines} today={today} />,
      }}
      actions={
        <div className="bm-actions">
          <button
            type="button"
            className="bm-act bm-act-primary"
            onClick={() => navigate('/compositions/' + composition.id)}
          >
            <Play aria-hidden="true" />
            Abrir
          </button>
          <button
            type="button"
            className="bm-act bm-act-secondary"
            onClick={onShare}
            disabled={!isOwner}
            title={isOwner ? 'Compartilhar e permissões' : 'Somente o proprietário compartilha'}
          >
            <Share2 aria-hidden="true" />
            Compartilhar
          </button>
          <button
            type="button"
            className="bm-act bm-act-secondary"
            disabled
            title="Duplicação de composição ainda não disponível"
          >
            <Copy aria-hidden="true" />
            Duplicar
          </button>
          <button
            type="button"
            className="bm-act bm-act-danger"
            onClick={onDelete}
            disabled={!isOwner}
            title={isOwner ? 'Excluir composição' : 'Somente o proprietário exclui'}
          >
            <Trash2 aria-hidden="true" />
            Excluir
          </button>
        </div>
      }
    />
  )
}
