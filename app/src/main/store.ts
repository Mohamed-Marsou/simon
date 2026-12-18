import { mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { ProjectSchema, SessionSchema, WorkspaceSchema } from '../shared/schema'
import type { Message, PlanProposal, Project, Session, SessionSummary, Step, Workspace } from '../shared/schema'
import { SEED_WORKSPACE } from '../shared/seed'

export const newId = (): string => randomUUID().slice(0, 8)
const now = (): string => new Date().toISOString()

function writeJson(path: string, data: unknown): void {
  const tmp = `${path}.tmp`
  writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8')
  renameSync(tmp, path)
}
const readJson = (path: string): unknown => JSON.parse(readFileSync(path, 'utf8'))

export function slugify(name: string): string {
  return name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'project'
}

// Plain files: <root>/workspaces/<ws>/{workspace.json, projects/<id>/{project.json, plan.md}, sessions/<id>.json}
export class DataStore {
  constructor(readonly root: string, readonly workspaceId = 'altio') {
    this.ensureSeed()
  }

  private get wsDir(): string { return join(this.root, 'workspaces', this.workspaceId) }
  projectDir(id: string): string { return join(this.wsDir, 'projects', id) }
  private sessionPath(id: string): string { return join(this.wsDir, 'sessions', `${id}.json`) }

  private ensureSeed(): void {
    mkdirSync(join(this.wsDir, 'projects'), { recursive: true })
    mkdirSync(join(this.wsDir, 'sessions'), { recursive: true })
    const f = join(this.wsDir, 'workspace.json')
    if (!existsSync(f)) writeJson(f, SEED_WORKSPACE)
  }

  workspace(): Workspace { return WorkspaceSchema.parse(readJson(join(this.wsDir, 'workspace.json'))) }

  // ---- projects
  listProjects(): Project[] {
    const dir = join(this.wsDir, 'projects')
    return readdirSync(dir, { withFileTypes: true })
      .filter((d) => d.isDirectory() && existsSync(join(dir, d.name, 'project.json')))
      .map((d) => ProjectSchema.parse(readJson(join(dir, d.name, 'project.json'))))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  }

  getProject(id: string): Project | null {
    const f = join(this.projectDir(id), 'project.json')
    return existsSync(f) ? ProjectSchema.parse(readJson(f)) : null
  }

  saveProject(p: Project): void {
    mkdirSync(this.projectDir(p.id), { recursive: true })
    writeJson(join(this.projectDir(p.id), 'project.json'), p)
  }

  createProject(name: string): Project {
    const base = slugify(name)
    let id = base, n = 2
    while (existsSync(this.projectDir(id))) id = `${base}-${n++}`
    const p: Project = { id, name: name.trim(), createdAt: now(), hasPlan: false, checklists: {} }
    this.saveProject(p)
    return p
  }

  readPlan(id: string): string {
    const f = join(this.projectDir(id), 'plan.md')
    return existsSync(f) ? readFileSync(f, 'utf8') : ''
  }

  // Writes plan.md and the per-agent checklists. Step ids look like SK-01.
  applyPlan(projectId: string, plan: PlanProposal): Project {
    const ws = this.workspace()
    const p = this.getProject(projectId)
    if (!p) throw new Error('PROJECT_NOT_FOUND')
    const checklists: Record<string, Step[]> = {}
    for (const agent of ws.agents) {
      const items = plan.checklists[agent.id]
      if (!items?.length) continue
      checklists[agent.id] = items.map((it, i) => ({
        id: `${agent.prefix}-${String(i + 1).padStart(2, '0')}`, title: it.title, required: it.required, state: 'todo' as const
      }))
    }
    const lines = [`# ${plan.projectName}`, '', plan.summary, '']
    for (const agent of ws.agents) {
      const steps = checklists[agent.id]
      if (!steps) continue
      lines.push(`## ${agent.name}`, '', ...steps.map((s) => `- [ ] ${s.id} ${s.title}${s.required ? '' : ' (optional)'}`), '')
    }
    writeFileSync(join(this.projectDir(projectId), 'plan.md'), lines.join('\n'), 'utf8')
    const next: Project = { ...p, name: plan.projectName, hasPlan: true, checklists }
    this.saveProject(next)
    return next
  }

  // ---- plan usage limits reported by the engine
  getLimits(): Record<string, { utilization: number; resetsAt?: number }> {
    const f = join(this.root, 'limits.json')
    return existsSync(f) ? (readJson(f) as Record<string, { utilization: number; resetsAt?: number }>) : {}
  }

  saveLimit(kind: string, v: { utilization: number; resetsAt?: number }): void {
    writeJson(join(this.root, 'limits.json'), { ...this.getLimits(), [kind]: v })
  }

  // ---- sessions
  listSessions(filter: { agentId?: string; projectId?: string | null } = {}): SessionSummary[] {
    const dir = join(this.wsDir, 'sessions')
    return readdirSync(dir)
      .filter((f) => f.endsWith('.json'))
      .map((f) => SessionSchema.parse(readJson(join(dir, f))))
      .filter((s) => (filter.agentId ? s.agentId === filter.agentId : true) && (filter.projectId === undefined ? true : s.projectId === filter.projectId))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map(({ messages, ...rest }) => ({ ...rest, messageCount: messages.length }))
  }

  getSession(id: string): Session | null {
    const f = this.sessionPath(id)
    return existsSync(f) ? SessionSchema.parse(readJson(f)) : null
  }

  saveSession(s: Session): void {
    s.updatedAt = now()
    writeJson(this.sessionPath(s.id), s)
  }

  createSession(agentId: string, projectId: string | null, title = 'New session'): Session {
    const s: Session = {
      id: newId(), workspaceId: this.workspaceId, agentId, projectId, title,
      createdAt: now(), updatedAt: now(), tokens: { input: 0, output: 0 }, memoryPct: 0, messages: []
    }
    this.saveSession(s)
    return s
  }

  addMessage(sessionId: string, m: Omit<Message, 'id' | 'ts'>): Message {
    const s = this.getSession(sessionId)
    if (!s) throw new Error('SESSION_NOT_FOUND')
    const msg: Message = { id: newId(), ts: now(), ...m }
    s.messages.push(msg)
    this.saveSession(s)
    return msg
  }
}
