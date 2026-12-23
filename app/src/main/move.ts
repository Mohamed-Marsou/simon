// Moving a project from one workspace to another: its steps, chats, history and files go with it.
// The two workspaces have different agents, so each agent's work is matched to one on the other side.
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { AgentDef, Message, Project, Session, Step } from '../shared/schema'
import { DataStore } from './store'
import { fileSlug } from './framework'

export const NEW_AGENT = 'new' // copy the agent, with its instructions and playbooks, to the other workspace

export interface MovePreview {
  agents: { id: string; name: string; match: string | null }[] // agents that have work on this project
  targets: { id: string; name: string }[] // who can take it over there
}

const wsDir = (store: DataStore, id: string): string => join(store.root, 'workspaces', id)
const subfolders = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory() && d.name !== 'files').map((d) => d.name)

function sessionsOf(store: DataStore, projectId: string): Session[] {
  return store.listSessions({ projectId }).map((s) => store.getSession(s.id)!)
}

// Every agent that owns something in the project. The master brain is matched on its own.
function involved(store: DataStore, p: Project): AgentDef[] {
  const dir = store.projectDir(p.id)
  const ids = new Set([...Object.keys(p.checklists), ...sessionsOf(store, p.id).map((s) => s.agentId), ...(existsSync(dir) ? subfolders(dir) : [])])
  return store.workspace().agents.filter((a) => a.kind !== 'master' && ids.has(a.id))
}

const matchFor = (a: AgentDef, there: AgentDef[]): AgentDef | undefined =>
  there.find((t) => t.kind !== 'master' && t.id === a.id) ?? there.find((t) => t.kind !== 'master' && t.name.toLowerCase() === a.name.toLowerCase())

function open(store: DataStore, projectId: string, toId: string): { p: Project; there: DataStore } {
  const p = store.getProject(projectId)
  if (!p) throw new Error('PROJECT_NOT_FOUND')
  if (toId === store.workspaceId || !store.listWorkspaces().some((w) => w.id === toId)) throw new Error('WORKSPACE_NOT_FOUND')
  return { p, there: new DataStore(store.root, store.kv, toId) }
}

export function movePreview(store: DataStore, projectId: string, toId: string): MovePreview {
  const { p, there } = open(store, projectId, toId)
  const agents = there.workspace().agents
  return {
    agents: involved(store, p).map((a) => ({ id: a.id, name: a.name, match: matchFor(a, agents)?.id ?? null })),
    targets: agents.filter((a) => a.kind !== 'master').map((a) => ({ id: a.id, name: a.name }))
  }
}

// Copies an agent into the other workspace and returns it as it is known there.
function copyAgent(store: DataStore, there: DataStore, a: AgentDef): AgentDef {
  const w = there.workspace()
  let id = a.id, n = 2
  while (w.agents.some((x) => x.id === id)) id = `${a.id}-${n++}`
  let prefix = a.prefix, i = 2
  while (w.agents.some((x) => x.prefix === prefix)) prefix = `${a.prefix[0]}${i++}`
  const parent = w.agents.find((x) => x.id === a.parent && x.kind === 'lead')?.id
  const copy: AgentDef = { id, name: a.name, icon: a.icon, role: a.role, kind: a.kind, prefix, ...(parent ? { parent } : {}) }
  there.saveWorkspace({ ...w, agents: [...w.agents, copy] })
  const fw = store.framework()
  const dir = join(wsDir(store, there.workspaceId), 'framework')
  mkdirSync(join(dir, 'agents'), { recursive: true })
  writeFileSync(join(dir, 'agents', `${id}.md`), `${fw.instructions(a.id) || a.role}\n`, 'utf8')
  for (const b of fw.playbooks(a.id)) {
    mkdirSync(join(dir, 'playbooks', id), { recursive: true })
    writeFileSync(join(dir, 'playbooks', id, `${fileSlug(b.name)}.md`), `${b.text}\n`, 'utf8')
  }
  there.framework()
  return copy
}

// Engine memory is tied to the old folder, so a moved chat carries a short note instead.
function noteFor(s: Session): string {
  const said = s.messages.filter((m: Message) => m.role !== 'tool' && m.text).slice(-6)
    .map((m) => `${m.role === 'user' ? 'Owner' : 'You'}: ${m.text.slice(0, 400)}`).join('\n')
  return [s.handoffNote, said && `The last messages of this chat:\n${said}`].filter(Boolean).join('\n\n').slice(-2000)
}

// Agent folders take their new names. Two agents merged into one keep both sets of files.
function renameFolders(dir: string, map: Map<string, string>): void {
  const moving = subfolders(dir).filter((f) => map.has(f) && map.get(f) !== f)
  for (const f of moving) renameSync(join(dir, f), join(dir, `_moving-${f}`))
  for (const f of moving) {
    const to = join(dir, map.get(f)!)
    mkdirSync(to, { recursive: true })
    for (const name of readdirSync(join(dir, `_moving-${f}`))) {
      const from = join(dir, `_moving-${f}`, name)
      if (existsSync(join(to, name))) appendFileSync(join(to, name), `\n\n${readFileSync(from, 'utf8')}`, 'utf8')
      else renameSync(from, join(to, name))
    }
    rmSync(join(dir, `_moving-${f}`), { recursive: true, force: true })
  }
}

export function moveProject(store: DataStore, projectId: string, toId: string, choices: Record<string, string> = {}): Project {
  const { p, there } = open(store, projectId, toId)
  const fromId = store.workspaceId, fromName = store.workspace().name
  const sessions = sessionsOf(store, projectId)
  const events = store.events(projectId)
  const work = involved(store, p)
  // Check every choice before anything changes.
  for (const a of work) {
    const c = choices[a.id]
    if (c && c !== NEW_AGENT && !there.workspace().agents.some((t) => t.id === c && t.kind !== 'master')) throw new Error('AGENT_NOT_FOUND')
  }

  let id = p.id, n = 2
  while (there.getProject(id) || existsSync(there.projectDir(id))) id = `${p.id}-${n++}`
  const dir = there.projectDir(id)
  mkdirSync(join(dir, '..'), { recursive: true })
  if (existsSync(store.projectDir(p.id))) {
    try { renameSync(store.projectDir(p.id), dir) } catch { throw new Error('FOLDER_IN_USE') }
  } else mkdirSync(dir, { recursive: true })

  const map = new Map<string, string>()
  const master = (s: DataStore): string => s.workspace().agents.find((a) => a.kind === 'master')?.id ?? 'master'
  map.set(master(store), master(there))
  for (const a of work) {
    const choice = choices[a.id] ?? matchFor(a, there.workspace().agents)?.id ?? NEW_AGENT
    map.set(a.id, choice === NEW_AGENT ? copyAgent(store, there, a).id : choice)
  }
  const to = (agentId: string): string => map.get(agentId) ?? agentId
  const rekey = <T>(r: Record<string, T[]>): Record<string, T[]> => {
    const out: Record<string, T[]> = {}
    for (const [k, v] of Object.entries(r)) out[to(k)] = [...(out[to(k)] ?? []), ...v]
    return out
  }

  // Steps take the new agent's prefix.
  const stepIds = new Map<string, string>()
  const checklists: Record<string, Step[]> = {}
  for (const [agentId, steps] of Object.entries(rekey(p.checklists))) {
    const prefix = there.workspace().agents.find((a) => a.id === agentId)?.prefix ?? 'ST'
    checklists[agentId] = steps.map((s, i) => {
      const next = `${prefix}-${String(i + 1).padStart(2, '0')}`
      stepIds.set(s.id, next)
      return { ...s, id: next }
    })
  }
  const next: Project = {
    ...p, id, checklists,
    ...(p.order ? { order: [...new Set(p.order.map(to))] } : {}),
    ...(p.side ? { side: [...new Set(p.side.map(to))] } : {})
  }

  renameFolders(dir, map)
  // A merged agent with a required step still open has not finished, whatever one of them wrote before.
  for (const [agentId, steps] of Object.entries(checklists)) {
    const summary = there.summaryPath(id, agentId)
    if (steps.some((s) => s.required && s.state === 'todo') && existsSync(summary)) renameSync(summary, summary.replace(/summary\.md$/, 'earlier-summary.md'))
  }

  there.saveProject(next)
  for (const e of events) there.addEvent(id, { type: e.type, text: e.text, ...(e.stepId ? { stepId: stepIds.get(e.stepId) ?? e.stepId } : {}) })
  // Keep the original times of the history.
  store.kv.set(`ws:${toId}:events:${id}`, there.events(id).map((e, i) => ({ ...e, ts: events[i].ts })))
  there.addEvent(id, { type: 'handoff', text: `Moved here from ${fromName}` })

  for (const s of sessions) {
    const note = s.sdkSessionId ? noteFor(s) : s.handoffNote
    const messages = s.messages.map((m) => ({
      ...m,
      ...(m.plan ? { plan: { ...m.plan, checklists: rekey(m.plan.checklists) } } : {}),
      ...(m.actions ? { actions: { ...m.actions, ...(m.actions.open ? { open: to(m.actions.open) } : {}), background: m.actions.background.map((b) => ({ ...b, agent: to(b.agent) })) } } : {})
    }))
    const { sdkSessionId: _gone, ...rest } = s
    store.kv.set(`ws:${toId}:session:${s.id}`, { ...rest, workspaceId: toId, agentId: to(s.agentId), projectId: id, messages, memoryPct: 0, ...(note ? { handoffNote: note } : {}) })
    store.kv.delete(`ws:${fromId}:session:${s.id}`)
  }
  store.kv.delete(`ws:${fromId}:events:${projectId}`)
  store.kv.delete(`ws:${fromId}:project:${projectId}`)
  if (next.hasPlan) there.writeDocs(next)
  else there.writeIndex(next)
  return next
}
