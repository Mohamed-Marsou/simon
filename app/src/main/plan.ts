import { ActionsSchema, PlanProposalSchema, type Actions, type PlanProposal } from '../shared/schema'

const FENCE = /```simon-plan\s*([\s\S]*?)```/

// Pulls the plan block out of the master brain's answer. Returns the answer without the block.
export function extractPlan(text: string, agentIds: string[]): { plan: PlanProposal | null; display: string } {
  const m = FENCE.exec(text)
  if (!m) return { plan: null, display: text.trim() }
  const display = text.replace(FENCE, '').replace(/\n{3,}/g, '\n\n').trim()
  try {
    const parsed = PlanProposalSchema.parse(JSON.parse(m[1]))
    const checklists = Object.fromEntries(Object.entries(parsed.checklists).filter(([id, items]) => agentIds.includes(id) && items.length > 0))
    if (Object.keys(checklists).length === 0) return { plan: null, display: `${display}\n\n(The plan had no usable steps. Ask me to write it again.)`.trim() }
    return { plan: { ...parsed, checklists }, display }
  } catch {
    return { plan: null, display: `${display}\n\n(The plan was malformed. Ask me to write it again.)`.trim() }
  }
}

const ACTIONS = /```simon-actions\s*([\s\S]*?)```/

export function extractActions(text: string, agentIds: string[]): { actions: Actions | null; display: string } {
  const m = ACTIONS.exec(text)
  if (!m) return { actions: null, display: text.trim() }
  const display = text.replace(ACTIONS, '').replace(/\n{3,}/g, '\n\n').trim()
  try {
    const a = ActionsSchema.parse(JSON.parse(m[1]))
    const ok = (id: string): boolean => id !== 'master' && agentIds.includes(id)
    const actions: Actions = { open: a.open && ok(a.open) ? a.open : undefined, dashboard: a.dashboard || undefined, background: a.background.filter((b) => ok(b.agent)).slice(0, 2) }
    return { actions: actions.open || actions.background.length || actions.dashboard ? actions : null, display }
  } catch {
    return { actions: null, display: `${display}\n\n(I could not set that up. Ask me again.)`.trim() }
  }
}
