import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Calendar,
  ChartGantt,
  Copy,
  Gauge,
  Hash,
  History,
  Info,
  ListTree,
  LoaderCircle,
  Lock,
  Play,
  Share2,
  Trash2,
  User,
} from 'lucide-react'
import { buildTimelineRows } from '@/domain/timeline'
import { formatDateTimeBR, todayISO } from '@/lib/dates'
import type { TaskRow } from '@/types/domain'
import {
  buildActivityGroups,
  flattenActivityGroups,
  formatPeriod,
  ROLE_LABEL,
  ROLE_TONE,
  scheduleProgress,
  scheduleRange,
  scheduleTimelineLines,
  sortActivityGroups,
  visibleTimelineLines,
  type ActivitySort,
} from '../domain/home'
import { ActivityTree } from './ActivityTree'
import { CardMeta } from './CardMeta'
import { HomeCard } from './HomeCard'
import { MiniTimeline } from './MiniTimeline'

interface ScheduleCardProps {
  project: {
    id: string
    name: string
    description: string
    created_at: string
    owner: { display_name: string | null } | null
  }
  role: 'owner' | 'editor' | 'viewer'
  tasks: TaskRow[]
  isDuplicating: boolean
  onShare: () => void
  onDuplicate: () => void
  onDelete: () => void
}

/** Card de cronograma: perfil, árvore de atividades e miniatura do Gantt. */
export function ScheduleCard({
  project,
  role,
  tasks,
  isDuplicating,
  onShare,
  onDuplicate,
  onDelete,
}: ScheduleCardProps) {
  const navigate = useNavigate()
  const isOwner = role === 'owner'

  // As subtarefas começam recolhidas: o card abre no índice das atividades.
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set())
  const [sort, setSort] = useState<ActivitySort>('board')
  const today = todayISO()

  const rows = useMemo(() => buildTimelineRows(tasks), [tasks])
  const groups = useMemo(() => sortActivityGroups(buildActivityGroups(rows), sort), [rows, sort])
  const visibleRows = useMemo(() => flattenActivityGroups(groups, expanded), [groups, expanded])
  const range = useMemo(() => scheduleRange(tasks), [tasks])
  const progress = useMemo(() => scheduleProgress(tasks), [tasks])
  const lines = useMemo(() => scheduleTimelineLines(groups), [groups])
  const visibleLines = useMemo(() => visibleTimelineLines(groups, expanded), [groups, expanded])

  const subtasks = tasks.filter((task) => task.parent_id).length

  function handleToggle(id: string) {
    setExpanded((previous) => {
      const next = new Set(previous)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const subtitle = groups.length + ' atividades · ' + subtasks + ' subtarefas · ' + formatPeriod(range.start, range.end)

  return (
    <HomeCard
      icon={<ChartGantt />}
      name={project.name}
      subtitle={subtitle}
      description={project.description}
      tabs={[
        { key: 'profile', label: 'Perfil', icon: <Info /> },
        { key: 'activities', label: 'Atividades', icon: <ListTree /> },
        { key: 'timeline', label: 'Linha do tempo', icon: <History /> },
      ]}
      panels={{
        profile: (
          <CardMeta
            rows={[
              { icon: Hash, label: 'ID', value: project.id.slice(0, 8) },
              { icon: Calendar, label: 'Criado', value: formatDateTimeBR(project.created_at) },
              { icon: User, label: 'Responsável', value: project.owner?.display_name ?? '—' },
              { icon: Gauge, label: 'Progresso', value: progress + '%' },
              { icon: Lock, label: 'Permissão', value: ROLE_LABEL[role], tone: ROLE_TONE[role] },
            ]}
          />
        ),
        activities: (
          <ActivityTree
            groups={groups}
            expanded={expanded}
            onToggle={handleToggle}
            sort={sort}
            onSortChange={setSort}
            total={tasks.length}
            visible={visibleRows.length}
            withoutDate={tasks.filter((task) => !task.start_date).length}
          />
        ),
        timeline: <MiniTimeline lines={lines} visibleLines={visibleLines} today={today} />,
      }}
      actions={
        <div className="bm-actions">
          <button
            type="button"
            className="bm-act bm-act-primary"
            onClick={() => navigate('/projects/' + project.id)}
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
            onClick={onDuplicate}
            disabled={isDuplicating}
            title="Duplicar (cria uma cópia sua, editável)"
          >
            {isDuplicating ? (
              <LoaderCircle className="animate-spin" aria-hidden="true" />
            ) : (
              <Copy aria-hidden="true" />
            )}
            Duplicar
          </button>
          <button
            type="button"
            className="bm-act bm-act-danger"
            onClick={onDelete}
            disabled={!isOwner}
            title={isOwner ? 'Excluir cronograma' : 'Somente o proprietário exclui'}
          >
            <Trash2 aria-hidden="true" />
            Excluir
          </button>
        </div>
      }
    />
  )
}
