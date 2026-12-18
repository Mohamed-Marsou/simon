import { mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync, existsSync, rmSync, copyFileSync } from 'node:fs'
import { basename, extname, join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { ProjectSchema, SessionSchema, SettingsSchema, WorkspaceSchema } from '../shared/schema'
import type { Settings, ProjectEvent, StepActionName, Message, PlanProposal, Project, Session, SessionSummary, Step, Workspace } from '../shared/schema'
import { SEED_WORKSPACE } from '../shared/seed'
import { loadFramework, type LoadedFramework } from './framework'
import { progress } from './prompts'
import { orderAgents } from '../shared/order'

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

// Plain files: <root>/workspaces/<ws>/{workspace.json, framework/, sessions/<id>.json,
// projects/<id>/{project.json, brief.md, brief-full.md, plan.md, status.md, notes.md, summaries/, reports/}}
export class DataStore {
  workspaceId: string

  constructor(readonly root: string, workspaceId?: string) {
    this.workspaceId = workspaceId ?? this.settings().workspaceId
    this.ensureSeed()
  }

  // ---- app settings and workspaces
  settings(): Settings {
    const f = join(this.root, 'settings.json')
    return SettingsSchema.parse(existsSync(f) ? readJson(f) : {})
  }

  saveSettings(patch: Partial<Settings>): Settings {
    const next = SettingsSchema.parse({ ...this.settings(), ...patch })
    mkdirSync(this.root, { recursive: true })
    writeJson(join(this.root, 'settings.json'), next)
    return next
  }

  listWorkspaces(): { id: string; name: string }[] {
    const dir = join(this.root, 'workspaces')
    return readdirSync(dir)
      .filter((id) => existsSync(join(dir, id, 'workspace.json')))
      .map((id) => ({ id, name: WorkspaceSchema.parse(readJson(join(dir, id, 'workspace.json'))).name }))
  }

  switchWorkspace(id: string): void {
    if (!this.listWorkspaces().some((w) => w.id === id)) throw new Error('WORKSPACE_NOT_FOUND')
    this.workspaceId = id
    this.ensureSeed()
    this.saveSettings({ workspaceId: id })
  }

  // A new workspace starts with the same placeholder agents, its own colour and no projects.
  createWorkspace(name: string): string {
    const clean = name.trim().slice(0, 30)
    if (!clean) throw new Error('NAME_REQUIRED')
    let id = slugify(clean), n = 2
    while (existsSync(join(this.root, 'workspaces', id))) id = `${slugify(clean)}-${n++}`
    const colours = ['#5bd69a', '#f0b45a', '#ff8fb1', '#8fd3ff']
    const accent = colours[this.listWorkspaces().length % colours.length]
    mkdirSync(join(this.root, 'workspaces', id), { recursive: true })
    writeJson(join(this.root, 'workspaces', id, 'workspace.json'), { ...SEED_WORKSPACE, id, name: clean, accent })
    this.switchWorkspace(id)
    return id
  }

  private get wsDir(): string { return join(this.root, 'workspaces', this.workspaceId) }
  projectDir(id: string): string { return join(this.wsDir, 'projects', id) }
  private sessionPath(id: string): string { return join(this.wsDir, 'sessions', `${id}.json`) }

  private ensureSeed(): void {
    if (!existsSync(join(this.wsDir, 'workspace.json')) && this.workspaceId !== SEED_WORKSPACE.id) this.workspaceId = SEED_WORKSPACE.id
    mkdirSync(join(this.wsDir, 'projects'), { recursive: true })
    mkdirSync(join(this.wsDir, 'sessions'), { recursive: true })
    const f = join(this.wsDir, 'workspace.json')
    if (!existsSync(f)) writeJson(f, SEED_WORKSPACE)
  }

  workspace(): Workspace { return WorkspaceSchema.parse(readJson(join(this.wsDir, 'workspace.json'))) }

  saveWorkspace(w: Workspace): void { writeJson(join(this.wsDir, 'workspace.json'), WorkspaceSchema.parse(w)) }

  addAgent(name: string, icon: string, role = ''): Workspace {
    const w = this.workspace()
    const clean = name.trim().slice(0, 40)
    if (!clean) throw new Error('NAME_REQUIRED')
    let id = slugify(clean), n = 2
    while (w.agents.some((a) => a.id === id)) id = `${slugify(clean)}-${n++}`
    const letters = clean.toUpperCase().replace(/[^A-Z]/g, '') || 'AG'
    let prefix = letters.slice(0, 2).padEnd(2, 'X'), i = 2
    while (w.agents.some((a) => a.prefix === prefix)) prefix = `${letters[0]}${i++}`
    const next = { ...w, agents: [...w.agents, { id, name: clean, icon, prefix, role: role.trim() || `${clean}: a custom agent.` }] }
    this.saveWorkspace(next)
    return next
  }

  framework(): LoadedFramework { return loadFramework(this.wsDir, this.workspace().agents) }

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
    const next: Project = { ...p, name: plan.projectName, hasPlan: true, checklists }
    this.saveProject(next)
    const dir = this.projectDir(projectId)
    writeFileSync(join(dir, 'brief.md'), `# ${plan.projectName}\n\n${plan.type ? `Type: ${plan.type}\n\n` : ''}${plan.brief || plan.summary}\n`, 'utf8')
    if (plan.details) writeFileSync(join(dir, 'brief-full.md'), plan.details, 'utf8')
    this.writeDocs(next)
    this.addEvent(projectId, { type: 'plan', text: `Plan approved: ${plan.projectName}` })
    return next
  }

  // Puts the agent the owner wants first, and marks agents that only work on the side.
  setFocus(projectId: string, open: string | undefined, side: string[]): void {
    const p = this.getProject(projectId)
    if (!p) return
    const ids = orderAgents(this.workspace().agents, p).map((a) => a.id)
    const next: Project = { ...p, side: [...new Set([...(p.side ?? []), ...side])].filter((id) => id !== open) }
    if (open) next.order = [open, ...ids.filter((id) => id !== open)]
    this.saveProject(next)
    if (next.hasPlan) this.writeDocs(next)
  }

  writeMissionReport(projectId: string, agentId: string, text: string): string {
    let name = `${agentId}-mission.md`, n = 2
    while (existsSync(join(this.projectDir(projectId), 'reports', name))) name = `${agentId}-mission-${n++}.md`
    this.writeIn(projectId, 'reports', name, text)
    return `reports/${name}`
  }

  // ---- names dictation should get right
  readWords(): string { return this.framework().words }
  saveWords(text: string): void { writeFileSync(join(this.framework().dir, 'words.txt'), text, 'utf8') }
  wordList(): string[] { return this.readWords().split(/[\s,;]+/).filter(Boolean) }

  // ---- tokens per day, for Analytics
  usage(): Record<string, number> {
    const f = join(this.wsDir, 'usage.json')
    return existsSync(f) ? (readJson(f) as Record<string, number>) : {}
  }

  addUsage(tokens: number, day = new Date().toLocaleDateString('en-CA')): void {
    const all = this.usage()
    writeJson(join(this.wsDir, 'usage.json'), { ...all, [day]: (all[day] ?? 0) + tokens })
  }

  // ---- a file the owner adds to a message is copied where agents may read it
  attach(projectId: string | null, source: string): string {
    const inProject = projectId !== null && this.getProject(projectId) !== null
    const dir = join(inProject ? this.projectDir(projectId) : this.wsDir, 'files')
    mkdirSync(dir, { recursive: true })
    const ext = extname(source), stem = basename(source, ext)
    let name = `${stem}${ext}`, n = 2
    while (existsSync(join(dir, name))) name = `${stem}-${n++}${ext}`
    copyFileSync(source, join(dir, name))
    return inProject ? `files/${name}` : join(dir, name)
  }

  // ---- history
  events(projectId: string): ProjectEvent[] {
    const f = join(this.projectDir(projectId), 'events.json')
    return existsSync(f) ? (readJson(f) as ProjectEvent[]) : []
  }

  addEvent(projectId: string, e: Omit<ProjectEvent, 'ts'>): void {
    writeJson(join(this.projectDir(projectId), 'events.json'), [...this.events(projectId), { ts: now(), ...e }])
  }

  // ---- checklists. Required steps block the steps after them, in the same agent and in later agents.
  stepAction(projectId: string, stepId: string, action: StepActionName, text = ''): Project {
    const p = this.getProject(projectId)
    if (!p) throw new Error('PROJECT_NOT_FOUND')
    const order = orderAgents(this.workspace().agents, p).map((a) => a.id).filter((id) => p.checklists[id])
    const side = new Set(p.side ?? [])
    const flat = order.flatMap((id) => p.checklists[id].map((s) => ({ agentId: id, s })))
    const at = flat.findIndex((x) => x.s.id === stepId)
    if (at === -1) throw new Error('STEP_NOT_FOUND')
    const { agentId, s } = flat[at]
    const why = text.trim()
    if ((action === 'skip' || action === 'revise') && !why) throw new Error('REASON_REQUIRED')
    if (action === 'reopen') {
      s.state = 'todo'; delete s.skipReason; delete s.doneAt
    } else {
      if (s.state !== 'todo') throw new Error('STEP_ALREADY_CLOSED')
      const waits = (x: { agentId: string; s: Step }): boolean => (side.has(agentId) ? x.agentId === agentId : !side.has(x.agentId))
      if (flat.slice(0, at).some((x) => x.s.required && x.s.state === 'todo' && waits(x))) throw new Error('STEP_BLOCKED')
      if (action === 'confirm') { s.state = 'done'; s.doneAt = now() }
      else if (action === 'skip') { s.state = 'skipped'; s.skipReason = why }
      else s.note = why
    }
    this.saveProject(p)
    this.addEvent(projectId, { type: action, stepId, text: why ? `${s.title}: ${why}` : s.title })
    const steps = p.checklists[agentId]
    if (action === 'reopen') rmSync(this.summaryPath(projectId, agentId), { force: true })
    else if (action !== 'revise' && steps.every((x) => !x.required || x.state !== 'todo') && !existsSync(this.summaryPath(projectId, agentId))) this.writeStepSummary(p, agentId)
    this.writeDocs(p)
    return p
  }

  addStep(projectId: string, agentId: string, title: string, required: boolean): Project {
    const p = this.getProject(projectId)
    const agent = this.workspace().agents.find((a) => a.id === agentId && a.id !== 'master')
    if (!p || !agent || !title.trim()) throw new Error('BAD_STEP')
    const list = p.checklists[agentId] ?? []
    const n = Math.max(0, ...list.map((s) => Number(s.id.split('-')[1]) || 0)) + 1
    const id = `${agent.prefix}-${String(n).padStart(2, '0')}`
    p.checklists[agentId] = [...list, { id, title: title.trim(), required, state: 'todo' }]
    p.hasPlan = true
    this.saveProject(p)
    rmSync(this.summaryPath(projectId, agentId), { force: true })
    this.writeDocs(p)
    this.addEvent(projectId, { type: 'add-step', stepId: id, text: title.trim() })
    return p
  }

  // ---- documents: a short file to start from, long files for detail
  summaryPath(projectId: string, agentId: string): string { return join(this.projectDir(projectId), 'summaries', `${agentId}.md`) }

  private writeIn(projectId: string, folder: string, name: string, text: string): void {
    const dir = join(this.projectDir(projectId), folder)
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, name), text, 'utf8')
  }

  // plan.md (ticked checklist) and status.md (where we are) are rebuilt after every change.
  writeDocs(p: Project): void {
    const agents = orderAgents(this.workspace().agents, p).filter((a) => p.checklists[a.id])
    const box = { todo: ' ', done: 'x', skipped: '-' }
    const plan = [`# ${p.name}`, '']
    for (const a of agents) plan.push(`## ${a.name}`, '', ...p.checklists[a.id].map((s) => `- [${box[s.state]}] ${s.id} ${s.title}${s.required ? '' : ' (optional)'}`), '')
    writeFileSync(join(this.projectDir(p.id), 'plan.md'), plan.join('\n'), 'utf8')
    const { done, total, pct } = progress(p)
    const current = agents.find((a) => !p.side?.includes(a.id) && p.checklists[a.id].some((s) => s.state === 'todo'))
    const step = current && p.checklists[current.id].find((s) => s.state === 'todo')
    const where = current && step ? `Now: ${current.name}, ${step.id} ${step.title}` : 'All steps are closed.'
    writeFileSync(join(this.projectDir(p.id), 'status.md'), `# Where we are\n\n${pct}% (${done} of ${total} steps)\n${where}\n`, 'utf8')
  }

  // Fallback summary from the checklist. The agent's own summary replaces it when it can write one.
  writeStepSummary(p: Project, agentId: string): void {
    const agent = this.workspace().agents.find((a) => a.id === agentId)
    if (!agent) return
    const lines = [`# Summary from ${agent.name}`, '']
    for (const s of p.checklists[agentId]) {
      const state = s.state === 'done' ? 'confirmed' : s.state === 'skipped' ? `skipped: ${s.skipReason}` : 'left open (optional)'
      lines.push(`- ${s.id} ${s.title} (${state})${s.note ? ` Note: ${s.note}` : ''}`)
    }
    this.writeIn(p.id, 'summaries', `${agentId}.md`, lines.join('\n'))
    this.addEvent(p.id, { type: 'handoff', text: `${agent.name} finished; notes passed on` })
  }

  writeAgentHandoff(projectId: string, agentId: string, summary: string, report: string): void {
    const name = this.workspace().agents.find((a) => a.id === agentId)?.name ?? agentId
    if (summary) this.writeIn(projectId, 'summaries', `${agentId}.md`, `# Summary from ${name}\n\n${summary}\n`)
    // Never overwrite a report the agent saved itself during the work.
    if (report && !existsSync(join(this.projectDir(projectId), 'reports', `${agentId}.md`))) this.writeIn(projectId, 'reports', `${agentId}.md`, report)
  }

  readSummaries(projectId: string, agentIds?: string[]): string {
    const ids = agentIds ?? this.workspace().agents.map((a) => a.id)
    return ids.map((id) => this.summaryPath(projectId, id)).filter(existsSync).map((f) => readFileSync(f, 'utf8')).join('\n\n')
  }

  // Every document of a project, by path relative to its folder.
  listDocs(projectId: string): string[] {
    if (!this.getProject(projectId)) return []
    const dir = this.projectDir(projectId)
    const top = ['brief.md', 'brief-full.md', 'status.md', 'plan.md', 'notes.md'].filter((f) => existsSync(join(dir, f)))
    const sub = ['summaries', 'reports'].flatMap((d) => (existsSync(join(dir, d)) ? readdirSync(join(dir, d)).filter((f) => f.endsWith('.md')).map((f) => `${d}/${f}`) : []))
    return [...top, ...sub]
  }

  readDoc(projectId: string, name: string): string {
    return this.listDocs(projectId).includes(name) ? readFileSync(join(this.projectDir(projectId), name), 'utf8') : ''
  }

  // ---- plan usage limits reported by the engine
  getLimits(): Record<string, { utilization: number; resetsAt?: number }> {
    const f = join(this.root, 'limits.json')
    return existsSync(f) ? (readJson(f) as Record<string, { utilization: number; resetsAt?: number }>) : {}
  }

  saveLimit(kind: string, v: { utilization: number; resetsAt?: number }): void {
    writeJson(join(this.root, 'limits.json'), { ...this.getLimits(), [kind]: v })
  }

  // ---- notes
  readNotes(projectId: string): string {
    const f = join(this.projectDir(projectId), 'notes.md')
    return existsSync(f) ? readFileSync(f, 'utf8') : ''
  }

  saveNotes(projectId: string, text: string): void {
    if (!this.getProject(projectId)) throw new Error('PROJECT_NOT_FOUND')
    writeFileSync(join(this.projectDir(projectId), 'notes.md'), text, 'utf8')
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
