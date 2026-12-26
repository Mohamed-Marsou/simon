// Bringing earlier work into the app, and adding up the time spent.
import { HistoryFileSchema, type HistoryFile, type Stats, type Sum } from '../shared/history'
import type { Project, Step } from '../shared/schema'
import { writeSession } from './records'
import { newId, type DataStore } from './store'
import { MOVED_TO } from './upgrade'

export interface Work {
  ref: string; projectId: string | null; agentId: string; title: string; started: string
  you: number; ai: number; messages: number; tools: number; tokens: number; cost: number
}

export function addWork(store: DataStore, w: Work): void {
  store.db.prepare('insert or ignore into history values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(store.workspaceId, w.ref, w.projectId, w.agentId, w.title, w.started, w.you, w.ai, w.messages, w.tools, w.tokens, w.cost)
}

// Safe to run again: projects that exist keep their progress, and a session is only brought in once.
export function importHistory(store: DataStore, input: unknown): { projects: number; sessions: number } {
  const file: HistoryFile = HistoryFileSchema.parse(input)
  const ws = store.workspace()
  if (file.workspace !== ws.id) throw new Error('OTHER_WORKSPACE')
  const fallback = ws.agents.find((a) => a.kind !== 'master') ?? ws.agents[0]
  // A file written before Altio had four leads names the old agents.
  const agent = (id: string) => ws.agents.find((a) => a.id === id) ?? ws.agents.find((a) => a.id === MOVED_TO[id]) ?? fallback
  const count = { projects: 0, sessions: 0 }

  store.db.transaction(() => {
    for (const p of file.projects) {
      if (store.getProject(p.id)) continue
      const checklists: Record<string, Step[]> = {}
      for (const [agentId, items] of Object.entries(p.checklists)) {
        const a = agent(agentId), list = (checklists[a.id] ??= [])
        for (const it of items) {
          list.push({ id: `${a.prefix}-${String(list.length + 1).padStart(2, '0')}`, title: it.title, required: false, state: it.done ? 'done' : 'todo' })
        }
      }
      const project: Project = { id: p.id, name: p.name, createdAt: p.createdAt, hasPlan: Object.keys(checklists).length > 0, checklists, ...(p.type ? { type: p.type } : {}) }
      store.saveProject(project)
      if (p.brief) store.putDoc(p.id, 'brief.md', `# ${p.name}\n\n${p.brief}\n`)
      if (p.decisions.length) store.putDoc(p.id, 'decisions.md', `# Decisions\n\n${p.decisions.map((d) => `- ${d}`).join('\n')}\n`)
      const steps = Object.entries(checklists).flatMap(([id, list]) => list.map((s) => ({ ...s, agent: agent(id).name })))
      const lines = (done: boolean): string => steps.filter((s) => (s.state === 'done') === done).map((s) => `- ${s.id} ${s.title} (${s.agent})`).join('\n') || '- Nothing.'
      store.putDoc(p.id, 'progress.md', `# Progress locked on ${file.lockedOn}\n\n## Done\n${lines(true)}\n\n## Still open\n${lines(false)}\n`)
      store.writeDocs(project)
      store.addEvent(p.id, { type: 'plan', text: `Progress locked on ${file.lockedOn}` })
      count.projects++
    }

    const seen = new Set((store.db.prepare('select ref from history where ws_id = ?').all(ws.id) as { ref: string }[]).map((r) => r.ref))
    for (const s of [...file.sessions].sort((a, b) => a.start.localeCompare(b.start))) {
      if (seen.has(s.ref)) continue
      const a = agent(s.agentId)
      const projectId = store.getProject(s.projectId) ? s.projectId : null
      const messages = [
        ...(s.first ? [{ id: newId(), role: 'user' as const, text: s.first, ts: s.start }] : []),
        ...(s.last ? [{ id: newId(), role: 'assistant' as const, text: s.last, ts: s.end, chip: 'From your history' }] : [])
      ]
      // Written directly so the chat keeps its own dates.
      writeSession(store.db, {
        id: newId(), workspaceId: ws.id, agentId: a.id, projectId, title: s.title, createdAt: s.start, updatedAt: s.end,
        tokens: { input: s.tokens, output: 0 }, memoryPct: 0, messages
      })
      addWork(store, { ref: s.ref, projectId, agentId: a.id, title: s.title, started: s.start, you: s.you, ai: s.ai, messages: s.messages, tools: s.tools, tokens: s.tokens, cost: s.cost })
      store.addUsage(Math.round(s.tokens), new Date(s.start).toLocaleDateString('en-CA'))
      count.sessions++
    }
  })()
  return count
}

export function stats(store: DataStore): Stats {
  const rows = store.db.prepare('select project_id, agent_id, started, you_s, ai_s, messages, tokens, cost from history where ws_id = ?').all(store.workspaceId) as
    { project_id: string | null; agent_id: string; started: string; you_s: number; ai_s: number; messages: number; tokens: number; cost: number }[]
  const zero = (): Sum => ({ sessions: 0, you: 0, ai: 0, messages: 0, tokens: 0, cost: 0 })
  const total = zero()
  const projects = new Map<string, Sum & { last: string }>(), agents = new Map<string, Sum>(), months = new Map<string, Sum>()
  const byDay: Record<string, number> = {}
  const add = (into: Sum, r: (typeof rows)[number]): void => {
    into.sessions++; into.you += r.you_s; into.ai += r.ai_s; into.messages += r.messages; into.tokens += r.tokens; into.cost += r.cost
  }
  const at = <T>(map: Map<string, T>, key: string, make: () => T): T => map.get(key) ?? map.set(key, make()).get(key)!
  for (const r of rows) {
    const day = new Date(r.started).toLocaleDateString('en-CA')
    add(total, r)
    add(at(agents, r.agent_id, zero), r)
    add(at(months, day.slice(0, 7), zero), r)
    byDay[day] = (byDay[day] ?? 0) + r.you_s + r.ai_s
    if (r.project_id) {
      const p = at(projects, r.project_id, () => ({ ...zero(), last: '' }))
      add(p, r)
      if (r.started > p.last) p.last = r.started
    }
  }
  const time = (x: Sum): number => x.you + x.ai
  return {
    total,
    activeDays: Object.keys(byDay).length,
    byProject: [...projects].flatMap(([id, s]) => { const p = store.getProject(id); return p ? [{ id, name: p.name, ...s }] : [] }).sort((a, b) => time(b) - time(a)),
    byAgent: [...agents].map(([id, s]) => ({ id, ...s })).sort((a, b) => time(b) - time(a)),
    byMonth: [...months].map(([month, s]) => ({ month, ...s })).sort((a, b) => a.month.localeCompare(b.month)),
    byDay
  }
}
