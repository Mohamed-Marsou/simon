import type { AgentDef, Project } from './schema'

// The owner's chosen order comes first; the rest follow the workspace order.
export function orderAgents(agents: AgentDef[], project: Project | null): AgentDef[] {
  const order = project?.order ?? []
  const rank = (a: AgentDef): number => { const i = order.indexOf(a.id); return i === -1 ? order.length + agents.indexOf(a) : i }
  return [...agents].sort((a, b) => rank(a) - rank(b))
}
