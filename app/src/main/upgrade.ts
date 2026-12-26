// One-time change of an Altio workspace from 3 leads with specialists to 4 leads. Projects, steps, chats and
// worked hours move to the new agents; nothing is deleted from the documents.
import { ALTIO_PACK } from '../shared/templates'
import { FrameworkSchema } from '../shared/frameworkSchema'
import type { Project, Workspace } from '../shared/schema'
import { agentFiles } from './framework'
import { readProject, writeProject, writeWorkspace } from './records'
import type { Db } from './db'

export const MOVED_TO: Record<string, string> = {
  desk: 'clients', scout: 'clients', closure: 'clients', expand: 'clients',
  studio: 'build', branding: 'build', dev: 'build',
  growth: 'marketing', content: 'marketing', ads: 'marketing'
}
const to = (id: string): string => MOVED_TO[id] ?? id
const unique = (ids: string[]): string[] => [...new Set(ids.map(to))]

export const isOldAltio = (w: Workspace): boolean => w.framework === 'altio' && ['desk', 'studio', 'growth'].every((id) => w.agents.some((a) => a.id === id))

export function upgradeAltio(db: Db, w: Workspace): void {
  if (!isOldAltio(w)) return
  const files = agentFiles(db, w.id)
  const oldOrder = w.agents.map((a) => a.id)
  // Agents the owner added stay, after the four.
  const own = w.agents.filter((a) => !MOVED_TO[a.id] && !ALTIO_PACK.agents.some((b) => b.id === a.id))
    .map((a) => (a.parent ? { ...a, parent: to(a.parent) } : a))

  db.transaction(() => {
    const ids = (db.prepare('select id from projects where ws_id = ?').all(w.id) as { id: string }[]).map((r) => r.id)
    for (const id of ids) {
      const p = readProject(db, w.id, id)!
      const checklists: Project['checklists'] = {}
      const rank = (agentId: string): number => { const i = (p.order ?? []).indexOf(agentId); return i === -1 ? 100 + oldOrder.indexOf(agentId) : i }
      for (const agentId of Object.keys(p.checklists).sort((x, y) => rank(x) - rank(y))) (checklists[to(agentId)] ??= []).push(...p.checklists[agentId])
      writeProject(db, w.id, { ...p, checklists, ...(p.order ? { order: unique(p.order) } : {}), ...(p.side ? { side: unique(p.side) } : {}) })
    }

    for (const [from, target] of Object.entries(MOVED_TO)) {
      db.prepare('update sessions set agent_id = ? where ws_id = ? and agent_id = ?').run(target, w.id, from)
      db.prepare('update history set agent_id = ? where ws_id = ? and agent_id = ?').run(target, w.id, from)
      // Skills the owner added follow their agent.
      for (const name of files.list(`playbooks/${from}`)) {
        const path = `playbooks/${target}/${files.get(`playbooks/${target}/${name}`) === undefined ? name : `${from}-${name}`}`
        files.put(path, files.get(`playbooks/${from}/${name}`)!)
        files.remove(`playbooks/${from}/${name}`)
      }
    }

    writeWorkspace(db, { ...w, agents: [...ALTIO_PACK.agents, ...own] })
    for (const a of ALTIO_PACK.agents) files.put(`agents/${a.id}.md`, `${ALTIO_PACK.instructions[a.id]}\n`)

    // Routing follows the new roster; the owner's other settings stay.
    const config = FrameworkSchema.parse(JSON.parse(files.get('framework.json') ?? '{}'))
    const next = FrameworkSchema.parse(ALTIO_PACK.config)
    const keep = <T,>(mine: Record<string, T>): Record<string, T> => Object.fromEntries(Object.entries(mine).filter(([id]) => !MOVED_TO[id]))
    files.put('framework.json', JSON.stringify({
      ...config, projectTypes: next.projectTypes,
      reads: { ...keep(config.reads), ...next.reads }, knowledge: { ...keep(config.knowledge), ...next.knowledge },
      tools: { ...keep(config.tools), ...next.tools }, models: keep(config.models)
    }, null, 2))
  })()
}
