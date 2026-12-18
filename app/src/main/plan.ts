import { PlanProposalSchema, type PlanProposal } from '../shared/schema'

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
