import { useCallback, useEffect, useState } from 'react'
import { listCompositions, listSharedCompositionIds } from '@/services/compositions'
import { listProjects, listSharedProjectIds } from '@/services/projects'
import { listHomeTasks } from '@/services/tasks'
import type { CompositionWithOwner, ProjectRole, ProjectWithOwner, TaskRow } from '@/types/domain'

export interface HomeData {
  projects: ProjectWithOwner[]
  compositions: CompositionWithOwner[]
  projectRoles: Map<string, ProjectRole>
  compositionRoles: Map<string, ProjectRole>
  tasksByProject: Map<string, TaskRow[]>
  isLoading: boolean
  loadError: string | null
  reload: () => Promise<void>
}

interface LoadedHomeData {
  projects: ProjectWithOwner[]
  compositions: CompositionWithOwner[]
  projectRoles: Map<string, ProjectRole>
  compositionRoles: Map<string, ProjectRole>
  tasksByProject: Map<string, TaskRow[]>
}

function emptyData(): LoadedHomeData {
  return {
    projects: [],
    compositions: [],
    projectRoles: new Map(),
    compositionRoles: new Map(),
    tasksByProject: new Map(),
  }
}

/**
 * Carrega os dados da tela inicial.
 *
 * Uma consulta por tipo: cronogramas, composições, compartilhamentos e o
 * resumo das atividades. O papel do usuário (Dono, Editor, Visualização) é
 * resolvido aqui e vira selo no card, no lugar das seções de texto.
 */
async function loadHomeData(userId: string): Promise<LoadedHomeData> {
  const [projectList, sharedProjectIds, compositionList, sharedCompositionIds, taskList] = await Promise.all([
    listProjects(),
    listSharedProjectIds(userId),
    listCompositions(),
    listSharedCompositionIds(userId),
    listHomeTasks(),
  ])

  const sharedProjects = new Set(sharedProjectIds)
  const sharedCompositions = new Set(sharedCompositionIds)

  const projectRoles = new Map<string, ProjectRole>()
  for (const project of projectList) {
    projectRoles.set(
      project.id,
      project.owner_id === userId ? 'owner' : sharedProjects.has(project.id) ? 'editor' : 'viewer',
    )
  }

  const compositionRoles = new Map<string, ProjectRole>()
  for (const composition of compositionList) {
    compositionRoles.set(
      composition.id,
      composition.owner_id === userId ? 'owner' : sharedCompositions.has(composition.id) ? 'editor' : 'viewer',
    )
  }

  const tasksByProject = new Map<string, TaskRow[]>()
  for (const task of taskList) {
    const bucket = tasksByProject.get(task.project_id)
    if (bucket) bucket.push(task)
    else tasksByProject.set(task.project_id, [task])
  }

  // Os itens do usuário vêm primeiro; dentro de cada grupo, o mais
  // atualizado no topo.
  const byOwnerThenRecency = (aOwner: string, aUpdated: string, bOwner: string, bUpdated: string) => {
    const aMine = aOwner === userId ? 0 : 1
    const bMine = bOwner === userId ? 0 : 1
    if (aMine !== bMine) return aMine - bMine
    return bUpdated.localeCompare(aUpdated)
  }

  return {
    projects: [...projectList].sort((a, b) =>
      byOwnerThenRecency(a.owner_id, a.updated_at, b.owner_id, b.updated_at),
    ),
    compositions: [...compositionList].sort((a, b) =>
      byOwnerThenRecency(a.owner_id, a.updated_at, b.owner_id, b.updated_at),
    ),
    projectRoles,
    compositionRoles,
    tasksByProject,
  }
}

/**
 * Dados da tela inicial.
 *
 * O papel do usuário (Dono, Editor, Visualização) é resolvido na carga e
 * vira selo no card, no lugar das seções "Meus / Compartilhados / Demais".
 */
export function useHomeData(userId: string): HomeData {
  const [data, setData] = useState<LoadedHomeData>(emptyData)
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  const reload = useCallback(async () => {
    const loaded = await loadHomeData(userId)
    setData(loaded)
    setLoadError(null)
    setIsLoading(false)
  }, [userId])

  useEffect(() => {
    if (!userId) return
    let cancelled = false
    loadHomeData(userId)
      .then((loaded) => {
        if (cancelled) return
        setData(loaded)
        setLoadError(null)
        setIsLoading(false)
      })
      .catch((err: unknown) => {
        if (cancelled) return
        setLoadError(err instanceof Error ? err.message : 'Não foi possível carregar os cronogramas.')
        setIsLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [userId])

  return {
    projects: data.projects,
    compositions: data.compositions,
    projectRoles: data.projectRoles,
    compositionRoles: data.compositionRoles,
    tasksByProject: data.tasksByProject,
    isLoading,
    loadError,
    reload,
  }
}
