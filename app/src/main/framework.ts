// The editable framework of a workspace: rules, agent instructions, playbooks, knowledge, project types and who reads what.
// Everything here is a plain file the owner can change in the app or in any editor.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DEFAULT_RULES, FrameworkSchema, type Framework, type FrameworkPack } from '../shared/frameworkSchema'
import type { AgentDef, Workspace } from '../shared/schema'

export { FrameworkSchema, DEFAULT_RULES }
export type { Framework }

const readText = (f: string): string => (existsSync(f) ? readFileSync(f, 'utf8').trim() : '')
const seed = (f: string, text: string): void => { if (!existsSync(f)) writeFileSync(f, text, 'utf8') }
export const fileSlug = (name: string): string => name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'note'

export interface Playbook { name: string; path: string; text: string; summary: string }

export type LoadedFramework = Framework & {
  dir: string; rules: string; goals: string; words: string
  role: (a: AgentDef) => string
  instructions: (agentId: string) => string
  playbooks: (agentId: string) => Playbook[]
  knowledgeFor: (agentId: string, cap: number) => string
  knowledgeFiles: () => { name: string; text: string }[]
}

// Writes a framework's files into a workspace folder. Existing files are kept unless `overwrite` is set.
export function installPack(wsDir: string, pack: FrameworkPack, overwrite = false): void {
  const dir = join(wsDir, 'framework')
  for (const d of ['agents', 'playbooks', 'knowledge']) mkdirSync(join(dir, d), { recursive: true })
  const put = (f: string, text: string): void => { if (overwrite) writeFileSync(f, text, 'utf8'); else seed(f, text) }
  put(join(dir, 'framework.json'), JSON.stringify(FrameworkSchema.parse(pack.config), null, 2))
  put(join(dir, 'rules.md'), pack.rules || DEFAULT_RULES)
  put(join(dir, 'goals.md'), pack.goals)
  put(join(dir, 'words.txt'), '')
  for (const a of pack.agents) put(join(dir, 'agents', `${a.id}.md`), `${pack.instructions[a.id] ?? a.role}\n`)
  for (const [agentId, list] of Object.entries(pack.playbooks)) {
    mkdirSync(join(dir, 'playbooks', agentId), { recursive: true })
    for (const p of list) put(join(dir, 'playbooks', agentId, `${fileSlug(p.name)}.md`), `${p.text}\n`)
  }
  for (const [name, text] of Object.entries(pack.knowledge)) put(join(dir, 'knowledge', name), text)
}

// The reverse: everything a workspace's framework holds, as one pack.
export function exportPack(wsDir: string, ws: Workspace): FrameworkPack {
  const fw = loadFramework(wsDir, ws.agents)
  return {
    id: fileSlug(ws.name), name: ws.name, description: '', agents: ws.agents,
    rules: fw.rules, goals: fw.goals,
    instructions: Object.fromEntries(ws.agents.map((a) => [a.id, fw.instructions(a.id)])),
    playbooks: Object.fromEntries(ws.agents.map((a) => [a.id, fw.playbooks(a.id).map((p) => ({ name: p.name, text: p.text }))]).filter(([, l]) => (l as unknown[]).length)),
    knowledge: Object.fromEntries(fw.knowledgeFiles().map((k) => [k.name, k.text])),
    config: FrameworkSchema.parse(JSON.parse(readFileSync(join(wsDir, 'framework', 'framework.json'), 'utf8')))
  }
}

export function loadFramework(wsDir: string, agents: AgentDef[]): LoadedFramework {
  const dir = join(wsDir, 'framework')
  for (const d of ['agents', 'playbooks', 'knowledge']) mkdirSync(join(dir, d), { recursive: true })
  const json = join(dir, 'framework.json')
  seed(json, JSON.stringify(FrameworkSchema.parse({}), null, 2))
  seed(join(dir, 'rules.md'), DEFAULT_RULES)
  seed(join(dir, 'goals.md'), '')
  seed(join(dir, 'words.txt'), '')
  for (const a of agents) seed(join(dir, 'agents', `${a.id}.md`), `${a.role}\n`)
  const instructions = (id: string): string => readText(join(dir, 'agents', `${id}.md`))
  const playbooks = (id: string): Playbook[] => {
    const d = join(dir, 'playbooks', id)
    if (!existsSync(d)) return []
    return readdirSync(d).filter((f) => f.endsWith('.md')).sort().map((f) => {
      const text = readText(join(d, f))
      return { name: f.slice(0, -3), path: join(d, f), text, summary: (text.split('\n').find((l) => l.trim() && !l.startsWith('#')) ?? '').slice(0, 100) }
    })
  }
  const knowledgeFiles = (): { name: string; text: string }[] => readdirSync(join(dir, 'knowledge')).filter((f) => f.endsWith('.md')).sort().map((name) => ({ name, text: readText(join(dir, 'knowledge', name)) }))
  const config = FrameworkSchema.parse(JSON.parse(readFileSync(json, 'utf8')))
  return {
    ...config,
    dir, rules: readText(join(dir, 'rules.md')), goals: readText(join(dir, 'goals.md')), words: readText(join(dir, 'words.txt')),
    role: (a) => instructions(a.id) || a.role,
    instructions, playbooks, knowledgeFiles,
    knowledgeFor: (agentId, cap) => (config.knowledge[agentId] ?? []).map((n) => {
      const t = readText(join(dir, 'knowledge', n))
      return t.length > cap ? `${t.slice(0, cap)}… (more in ${join(dir, 'knowledge', n)})` : t
    }).filter(Boolean).join('\n\n')
  }
}

export function removeAgentFiles(wsDir: string, agentId: string): void {
  rmSync(join(wsDir, 'framework', 'agents', `${agentId}.md`), { force: true })
  rmSync(join(wsDir, 'framework', 'playbooks', agentId), { recursive: true, force: true })
}
