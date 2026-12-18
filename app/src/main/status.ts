import type { Project, Workspace } from '../shared/schema'

const STATUS = /^\s*(so,?\s+)?(where (are|am) (we|i)( at| now)?|what('s| is) (the |our )?(status|progress)|status( update)?|progress|how far (are|have) we( got)?)\s*[?.!]*\s*$/i
export const isStatusQuestion = (text: string): boolean => STATUS.test(text)

interface Line { done: number; total: number; pct: number; next: string | null; agent: string | null }

function summarise(ws: Workspace, p: Project): Line {
  const order = ws.agents.filter((a) => p.checklists[a.id])
  const all = order.flatMap((a) => p.checklists[a.id].map((s) => ({ a, s })))
  const done = all.filter((x) => x.s.state === 'done').length
  const total = all.length - all.filter((x) => x.s.state === 'skipped').length
  const next = all.find((x) => x.s.state === 'todo' && x.s.required) ?? all.find((x) => x.s.state === 'todo')
  return { done, total, pct: total ? Math.round((done / total) * 100) : 0, next: next ? `${next.s.id} ${next.s.title}` : null, agent: next?.a.name ?? null }
}

// Answered from the project files: no model call, no tokens.
export function statusAnswer(ws: Workspace, projects: Project[], currentId: string | null): string {
  if (!projects.length) return 'No projects yet. Tell me what you want to make.'
  const out: string[] = []
  const current = projects.find((p) => p.id === currentId)
  if (current) {
    const l = summarise(ws, current)
    out.push(current.hasPlan ? `${current.name}: ${l.pct}% (${l.done} of ${l.total} steps).` : `${current.name}: no plan yet.`)
    if (current.hasPlan) out.push(l.next ? `Next: ${l.next} (${l.agent}).` : 'Every step is closed.')
  }
  const others = projects.filter((p) => p.id !== currentId)
  if (others.length) out.push('', current ? 'Other projects:' : 'Your projects:', ...others.map((p) => `- ${p.name}: ${p.hasPlan ? `${summarise(ws, p).pct}%` : 'no plan yet'}`))
  if (projects.length > ws.projectLimit) out.push('', `You have ${projects.length} open projects, above your limit of ${ws.projectLimit}.`)
  return out.join('\n')
}
