import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Project, SessionSummary, Workspace } from '@shared/schema'

interface Ctx {
  ready: boolean
  workspace: Workspace
  projects: Project[]
  sessions: SessionSummary[]
  activeId: string | null
  active: Project | null
  setActiveId: (id: string | null) => void
  refresh: () => Promise<void>
  createProject: (name: string) => Promise<Project>
}

const AppDataCtx = createContext<Ctx | null>(null)
export const useAppData = (): Ctx => {
  const c = useContext(AppDataCtx)
  if (!c) throw new Error('AppDataProvider missing')
  return c
}

const EMPTY_WS: Workspace = { id: '', name: '', voiceId: 'simon', accent: '#5b9dff', projectLimit: 5, memoryLimit: 70, framework: 'altio', agents: [] }

export function AppDataProvider({ children }: { children: ReactNode }) {
  const [workspace, setWorkspace] = useState<Workspace>(EMPTY_WS)
  const [projects, setProjects] = useState<Project[]>([])
  const [sessions, setSessions] = useState<SessionSummary[]>([])
  const [activeId, setActiveId] = useState<string | null>(null)
  const [ready, setReady] = useState(false)

  const refresh = useCallback(async () => {
    const [d, ss] = await Promise.all([window.simon.data.load(), window.simon.sessions.list()])
    setWorkspace(d.workspace); setProjects(d.projects); setSessions(ss)
    document.documentElement.style.setProperty('--accent', d.workspace.id === 'altio' ? '' : d.workspace.accent)
    setActiveId((cur) => (cur && d.projects.some((p) => p.id === cur) ? cur : d.projects[d.projects.length - 1]?.id ?? null))
    setReady(true)
  }, [])
  useEffect(() => { void refresh() }, [refresh])

  const createProject = useCallback(async (name: string) => {
    const p = await window.simon.data.createProject(name)
    await refresh(); setActiveId(p.id)
    return p
  }, [refresh])

  const value = useMemo<Ctx>(() => ({
    ready, workspace, projects, sessions, activeId, active: projects.find((p) => p.id === activeId) ?? null, setActiveId, refresh, createProject
  }), [ready, workspace, projects, sessions, activeId, refresh, createProject])
  return <AppDataCtx.Provider value={value}>{children}</AppDataCtx.Provider>
}
