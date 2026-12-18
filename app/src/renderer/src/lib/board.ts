import type { AgentDef, Project, Step } from '@shared/schema'
import { orderAgents } from '@shared/order'

export type StepView = Step & { view: 'done' | 'skipped' | 'now' | 'locked'; needs?: string }
export interface ColumnView {
  agent: AgentDef
  steps: StepView[]
  done: number
  total: number
  mode: 'collapsed' | 'active' | 'queued'
  startsAfter?: string
}
export interface Progress { done: number; skipped: number; total: number; pct: number; stage: number; stages: number }

const resolved = (s: Step): boolean => s.state !== 'todo'

export function deriveBoard(project: Project | null, agents: AgentDef[]): { columns: ColumnView[]; progress: Progress } {
  const empty: Progress = { done: 0, skipped: 0, total: 0, pct: 0, stage: 0, stages: 0 }
  if (!project) return { columns: [], progress: empty }
  const withSteps = orderAgents(agents, project).filter((a) => a.id !== 'master' && project.checklists[a.id]?.length)
  let activeFound = false
  let prevLast: string | undefined
  const columns: ColumnView[] = withSteps.map((agent) => {
    const steps = project.checklists[agent.id]
    const complete = steps.every(resolved)
    const blocking = steps.some((s) => s.required && !resolved(s))
    // Only unfinished required steps hold back the agents after this one.
    const side = project.side?.includes(agent.id) ?? false // works alongside: waits for nobody, holds nobody back
    const mode: ColumnView['mode'] = complete ? 'collapsed' : activeFound && !side ? 'queued' : 'active'
    if (mode === 'active' && blocking && !side) activeFound = true
    let nowSeen = false
    const views: StepView[] = steps.map((st, i) => {
      if (st.state === 'done') return { ...st, view: 'done' }
      if (st.state === 'skipped') return { ...st, view: 'skipped' }
      if (mode === 'active' && !nowSeen) { nowSeen = true; return { ...st, view: 'now' } }
      return { ...st, view: 'locked', needs: mode === 'active' ? steps[i - 1]?.id : prevLast }
    })
    const col: ColumnView = {
      agent, steps: views, done: steps.filter((s) => s.state === 'done').length, total: steps.length, mode,
      startsAfter: mode === 'queued' ? prevLast : undefined
    }
    if (!side) prevLast = steps[steps.length - 1].id
    return col
  })
  const all = withSteps.flatMap((a) => project.checklists[a.id])
  const done = all.filter((s) => s.state === 'done').length
  const skipped = all.filter((s) => s.state === 'skipped').length
  const denom = all.length - skipped
  const activeIdx = columns.findIndex((c) => c.mode === 'active' && !project.side?.includes(c.agent.id))
  return {
    columns,
    progress: { done, skipped, total: all.length, pct: denom > 0 ? Math.round((done / denom) * 100) : 0, stage: activeIdx === -1 ? columns.length : activeIdx + 1, stages: columns.length }
  }
}
