// The editable framework of a workspace: rules, agent instructions, playbooks, knowledge, project types and who reads what.
// Each piece is a named text in the database (rules.md, agents/scout.md, playbooks/scout/x.md), edited in the app.
import { DEFAULT_RULES, FrameworkSchema, type Framework, type FrameworkPack } from '../shared/frameworkSchema'
import type { AgentDef, Workspace } from '../shared/schema'
import type { Db } from './db'
import { parseSkill, skillSummary } from '../shared/skills'

export { FrameworkSchema, DEFAULT_RULES }
export type { Framework }

export const fileSlug = (name: string): string => name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'note'

export function agentFiles(db: Db, wsId: string) {
  const get = (path: string): string | undefined => (db.prepare('select text from agent_files where ws_id = ? and path = ?').get(wsId, path) as { text: string } | undefined)?.text
  return {
    get,
    read: (path: string): string => (get(path) ?? '').trim(),
    put: (path: string, text: string): void => { db.prepare('insert into agent_files values (?, ?, ?) on conflict(ws_id, path) do update set text = excluded.text').run(wsId, path, text) },
    seed: (path: string, text: string): void => { db.prepare('insert or ignore into agent_files values (?, ?, ?)').run(wsId, path, text) },
    remove: (path: string): void => { db.prepare('delete from agent_files where ws_id = ? and path = ?').run(wsId, path) },
    // Names directly under a folder, sorted.
    list: (folder: string): string[] => (db.prepare('select path from agent_files where ws_id = ? and substr(path, 1, ?) = ? order by path').all(wsId, folder.length + 1, `${folder}/`) as { path: string }[])
      .map((r) => r.path.slice(folder.length + 1)).filter((n) => !n.includes('/') && n.endsWith('.md'))
  }
}

export interface Playbook { name: string; path: string; text: string; summary: string }

export type LoadedFramework = Framework & {
  rules: string; goals: string; words: string
  role: (a: AgentDef) => string
  instructions: (agentId: string) => string
  playbooks: (agentId: string) => Playbook[]
  knowledgeFor: (agentId: string, cap: number) => string
  knowledgeFiles: () => { name: string; text: string }[]
}

// Writes a framework's texts for a workspace. What is already there is kept unless `overwrite` is set.
export function installPack(db: Db, wsId: string, pack: FrameworkPack, overwrite = false): void {
  const files = agentFiles(db, wsId)
  const put = overwrite ? files.put : files.seed
  put('framework.json', JSON.stringify(FrameworkSchema.parse(pack.config), null, 2))
  put('rules.md', pack.rules || DEFAULT_RULES)
  put('goals.md', pack.goals)
  put('words.txt', '')
  for (const a of pack.agents) put(`agents/${a.id}.md`, `${pack.instructions[a.id] ?? a.role}\n`)
  for (const [agentId, list] of Object.entries(pack.playbooks)) {
    for (const p of list) put(`playbooks/${agentId}/${fileSlug(p.name)}.md`, `${p.text}\n`)
  }
  for (const [name, text] of Object.entries(pack.knowledge)) put(`knowledge/${name}`, text)
}

// The reverse: everything a workspace's framework holds, as one pack.
export function exportPack(db: Db, ws: Workspace): FrameworkPack {
  const fw = loadFramework(db, ws.id, ws.agents)
  return {
    id: fileSlug(ws.name), name: ws.name, description: '', agents: ws.agents,
    rules: fw.rules, goals: fw.goals,
    instructions: Object.fromEntries(ws.agents.map((a) => [a.id, fw.instructions(a.id)])),
    playbooks: Object.fromEntries(ws.agents.map((a) => [a.id, fw.playbooks(a.id).map((p) => ({ name: p.name, text: p.text }))]).filter(([, l]) => (l as unknown[]).length)),
    knowledge: Object.fromEntries(fw.knowledgeFiles().map((k) => [k.name, k.text])),
    config: FrameworkSchema.parse(JSON.parse(agentFiles(db, ws.id).get('framework.json')!))
  }
}

export function loadFramework(db: Db, wsId: string, agents: AgentDef[]): LoadedFramework {
  const files = agentFiles(db, wsId)
  files.seed('framework.json', JSON.stringify(FrameworkSchema.parse({}), null, 2))
  files.seed('rules.md', DEFAULT_RULES)
  files.seed('goals.md', '')
  files.seed('words.txt', '')
  for (const a of agents) files.seed(`agents/${a.id}.md`, `${a.role}\n`)
  const instructions = (id: string): string => files.read(`agents/${id}.md`)
  const playbooks = (id: string): Playbook[] => files.list(`playbooks/${id}`).map((f) => {
    const text = files.read(`playbooks/${id}/${f}`)
    return { name: f.slice(0, -3), path: `playbooks/${id}/${f}`, text, summary: skillSummary(parseSkill(text, f.slice(0, -3))) }
  })
  const knowledgeFiles = (): { name: string; text: string }[] => files.list('knowledge').map((name) => ({ name, text: files.read(`knowledge/${name}`) }))
  const config = FrameworkSchema.parse(JSON.parse(files.get('framework.json')!))
  return {
    ...config,
    rules: files.read('rules.md'), goals: files.read('goals.md'), words: files.read('words.txt'),
    role: (a) => instructions(a.id) || a.role,
    instructions, playbooks, knowledgeFiles,
    knowledgeFor: (agentId, cap) => (config.knowledge[agentId] ?? []).map((n) => {
      const t = files.read(`knowledge/${n}`)
      return t.length > cap ? `${t.slice(0, cap)}… (more in knowledge/${n})` : t
    }).filter(Boolean).join('\n\n')
  }
}

// Early versions shipped ready-made skills with Altio. Agents now start with none, so the untouched ones
// are taken out. A skill the owner changed is kept.
export function removeShippedSkills(db: Db, wsId: string, shipped: FrameworkPack['playbooks']): void {
  const files = agentFiles(db, wsId)
  for (const [agentId, list] of Object.entries(shipped)) {
    for (const p of list) {
      const path = `playbooks/${agentId}/${fileSlug(p.name)}.md`
      if (files.get(path)?.trim() === p.text.trim()) files.remove(path)
    }
  }
}

export function removeAgentFiles(db: Db, wsId: string, agentId: string): void {
  const files = agentFiles(db, wsId)
  files.remove(`agents/${agentId}.md`)
  for (const name of files.list(`playbooks/${agentId}`)) files.remove(`playbooks/${agentId}/${name}`)
}
