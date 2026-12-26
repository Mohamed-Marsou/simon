import { mkdirSync, readdirSync, writeFileSync, existsSync, copyFileSync } from 'node:fs'
import { basename, dirname, extname, join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { SettingsSchema, WorkspaceSchema } from '../shared/schema'
import type { Settings, ProjectEvent, StepActionName, Message, PlanProposal, Project, Session, SessionSummary, Step, Workspace } from '../shared/schema'
import { SEED_WORKSPACE } from '../shared/seed'
import type { FrameworkPack } from '../shared/frameworkSchema'
import { FrameworkPackSchema } from '../shared/frameworkSchema'
import { templateById } from '../shared/templates'
import type { AgentDef } from '../shared/schema'
import { buildDashboard, renderDashboard, type DashboardData } from '../shared/dashboard'
import { FrameworkSchema, type Framework } from '../shared/frameworkSchema'
import { createSchema, openDb, type Db } from './db'
import type { Change } from './undo'
import { readEvents, readProject, readSession, readWorkspace, sessionFrom, writeEvent, writeProject, writeSession, writeWorkspace } from './records'
import { agentFiles, exportPack, fileSlug, installPack, loadFramework, removeAgentFiles, removeShippedSkills, type LoadedFramework } from './framework'
import { progress } from './prompts'
import { SHIPPED_SKILLS } from '../shared/templates/shippedSkills'
import { orderAgents } from '../shared/order'
import { upgradeAltio } from './upgrade'

export const newId = (): string => randomUUID().slice(0, 8)
const now = (): string => new Date().toISOString()

export function slugify(name: string): string {
  return name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'project'
}

// The order documents are listed in; anything else follows.
const TOP_DOCS = ['INDEX.md', 'brief.md', 'brief-full.md', 'decisions.md', 'status.md', 'plan.md', 'notes.md']
const DECISIONS_HEAD = '# Decisions\n\nOne line each: who, date, area, what was decided, why.\n\n'

const openPlain = (root: string): Db => { mkdirSync(root, { recursive: true }); return openDb(join(root, 'simon.db')) }

// Everything the app knows is in the database (encrypted in production): settings, workspaces, agents and their
// instructions, projects, steps, chats and project documents. On disk there are only attachments and the files
// the owner asked an agent to create: <root>/workspaces/<ws>/projects/<id>/...
export class DataStore {
  workspaceId: string

  constructor(readonly root: string, readonly db: Db = openPlain(root), workspaceId?: string, readonly seed: FrameworkPack = templateById('altio')) {
    createSchema(db)
    this.workspaceId = workspaceId ?? this.settings().workspaceId
    this.ensureSeed()
    this.clearShippedSkills()
    for (const w of this.listWorkspaces()) upgradeAltio(this.db, readWorkspace(this.db, w.id)!)
  }

  private clearShippedSkills(): void {
    if (this.db.prepare("select 1 from settings where key = 'shippedSkillsCleared'").get()) return
    this.db.transaction(() => {
      for (const w of this.listWorkspaces()) removeShippedSkills(this.db, w.id, SHIPPED_SKILLS)
      this.db.prepare("insert into settings values ('shippedSkillsCleared', 'true')").run()
    })()
  }

  // ---- app settings and workspaces
  settings(): Settings {
    const rows = this.db.prepare('select key, value from settings').all() as { key: string; value: string }[]
    return SettingsSchema.parse(Object.fromEntries(rows.map((r) => [r.key, JSON.parse(r.value)])))
  }

  saveSettings(patch: Partial<Settings>): Settings {
    const next = SettingsSchema.parse({ ...this.settings(), ...patch })
    const put = this.db.prepare('insert into settings values (?, ?) on conflict(key) do update set value = excluded.value')
    this.db.transaction(() => { for (const [k, v] of Object.entries(next)) put.run(k, JSON.stringify(v)) })()
    return next
  }

  listWorkspaces(): { id: string; name: string }[] {
    return this.db.prepare('select id, name from workspaces order by id').all() as { id: string; name: string }[]
  }

  switchWorkspace(id: string): void {
    if (!this.listWorkspaces().some((w) => w.id === id)) throw new Error('WORKSPACE_NOT_FOUND')
    this.workspaceId = id
    this.ensureSeed()
    this.saveSettings({ workspaceId: id })
  }

  // A new workspace starts from a framework: a bundled template or an imported pack. Its own colour, no projects.
  createWorkspace(name: string, template: string | FrameworkPack = 'general'): string {
    const pack = typeof template === 'string' ? templateById(template) : FrameworkPackSchema.parse(template)
    const clean = name.trim().slice(0, 30)
    if (!clean) throw new Error('NAME_REQUIRED')
    let id = slugify(clean), n = 2
    while (readWorkspace(this.db, id)) id = `${slugify(clean)}-${n++}`
    const colours = ['#5bd69a', '#f0b45a', '#ff8fb1', '#8fd3ff']
    const accent = colours[this.listWorkspaces().length % colours.length]
    this.db.transaction(() => {
      writeWorkspace(this.db, WorkspaceSchema.parse({ ...SEED_WORKSPACE, id, name: clean, accent, framework: pack.id, agents: pack.agents }))
      installPack(this.db, id, pack)
    })()
    this.switchWorkspace(id)
    return id
  }

  // What deleting the current workspace would take with it.
  workspaceContents(): { projects: number; chats: number } {
    const n = (table: string): number => (this.db.prepare(`select count(*) as n from ${table} where ws_id = ?`).get(this.workspaceId) as { n: number }).n
    return { projects: n('projects'), chats: n('sessions') }
  }

  // Removes the current workspace and everything recorded for it, then returns to Altio. The built-in one stays.
  // Returns the folder with its ordinary files, for the caller to put in the Recycle Bin.
  deleteWorkspace(): string {
    const id = this.workspaceId
    if (id === SEED_WORKSPACE.id) throw new Error('CANNOT_DELETE')
    const folder = join(this.root, 'workspaces', id)
    this.db.transaction(() => {
      this.db.prepare('delete from undo where message_id in (select m.id from messages m join sessions s on s.id = m.session_id where s.ws_id = ?)').run(id)
      this.db.prepare('delete from messages where session_id in (select id from sessions where ws_id = ?)').run(id)
      for (const t of ['sessions', 'projects', 'steps', 'events', 'documents', 'usage', 'history', 'agent_files', 'agents']) this.db.prepare(`delete from ${t} where ws_id = ?`).run(id)
      this.db.prepare('delete from workspaces where id = ?').run(id)
    })()
    this.switchWorkspace(SEED_WORKSPACE.id)
    return folder
  }

  private get wsDir(): string { return join(this.root, 'workspaces', this.workspaceId) }
  projectDir(id: string): string { return join(this.wsDir, 'projects', id) }

  private ensureSeed(): void {
    if (!readWorkspace(this.db, this.workspaceId) && this.workspaceId !== SEED_WORKSPACE.id) this.workspaceId = SEED_WORKSPACE.id
    mkdirSync(join(this.wsDir, 'projects'), { recursive: true })
    if (!readWorkspace(this.db, this.workspaceId)) {
      this.db.transaction(() => {
        writeWorkspace(this.db, WorkspaceSchema.parse({ ...SEED_WORKSPACE, framework: this.seed.id, agents: this.seed.agents }))
        installPack(this.db, this.workspaceId, this.seed)
      })()
    }
  }

  workspace(): Workspace { return readWorkspace(this.db, this.workspaceId)! }

  saveWorkspace(w: Workspace): void { writeWorkspace(this.db, WorkspaceSchema.parse(w)) }

  addAgent(name: string, icon: string, role = '', opts: { kind?: 'lead' | 'specialist'; parent?: string } = {}): Workspace {
    const w = this.workspace()
    const clean = name.trim().slice(0, 40)
    if (!clean) throw new Error('NAME_REQUIRED')
    let id = slugify(clean), n = 2
    while (w.agents.some((a) => a.id === id)) id = `${slugify(clean)}-${n++}`
    const letters = clean.toUpperCase().replace(/[^A-Z]/g, '') || 'AG'
    let prefix = letters.slice(0, 2).padEnd(2, 'X'), i = 2
    while (w.agents.some((a) => a.prefix === prefix)) prefix = `${letters[0]}${i++}`
    const kind = opts.kind ?? 'specialist'
    const parent = kind === 'specialist' && opts.parent && w.agents.some((a) => a.id === opts.parent && a.kind === 'lead') ? opts.parent : undefined
    const agent: AgentDef = { id, name: clean, icon, prefix, role: role.trim() || `${clean}: a custom agent.`, kind, ...(parent ? { parent } : {}) }
    const next = { ...w, agents: [...w.agents, agent] }
    this.saveWorkspace(next)
    this.framework() // writes the new agent's instructions
    return next
  }

  updateAgent(id: string, patch: { name?: string; icon?: string; role?: string; kind?: 'lead' | 'specialist'; parent?: string | null }): Workspace {
    const w = this.workspace()
    const cur = w.agents.find((a) => a.id === id)
    if (!cur) throw new Error('AGENT_NOT_FOUND')
    const next: AgentDef = { ...cur }
    if (patch.name !== undefined) { next.name = patch.name.trim().slice(0, 40); if (!next.name) throw new Error('NAME_REQUIRED') }
    if (patch.icon !== undefined && cur.kind !== 'master') next.icon = patch.icon
    if (patch.icon !== undefined && cur.kind === 'master') next.icon = patch.icon
    if (patch.role !== undefined) next.role = patch.role.trim().slice(0, 200)
    if (cur.kind !== 'master') {
      if (patch.kind) next.kind = patch.kind
      if (patch.parent !== undefined) {
        const lead = w.agents.find((a) => a.id === patch.parent && a.kind === 'lead' && a.id !== id)
        if (patch.parent && !lead) throw new Error('BAD_PARENT')
        if (patch.parent) next.parent = patch.parent; else delete next.parent
      }
      if (next.kind === 'lead') delete next.parent
    }
    const agents = w.agents.map((a) => (a.id === id ? next : a.parent === id && next.kind !== 'lead' ? { ...a, parent: undefined } : a))
    this.saveWorkspace({ ...w, agents })
    return this.workspace()
  }

  removeAgent(id: string): Workspace {
    const w = this.workspace()
    const cur = w.agents.find((a) => a.id === id)
    if (!cur || cur.kind === 'master') throw new Error('CANNOT_REMOVE')
    if (this.listProjects().some((p) => p.checklists[id]?.length)) throw new Error('AGENT_IN_USE')
    this.saveWorkspace({ ...w, agents: w.agents.filter((a) => a.id !== id).map((a) => (a.parent === id ? { ...a, parent: undefined } : a)) })
    removeAgentFiles(this.db, this.workspaceId, id)
    return this.workspace()
  }

  exportFramework(): FrameworkPack { return exportPack(this.db, this.workspace()) }

  // Everything the framework editor shows.
  frameworkView(): { config: Framework; rules: string; goals: string; instructions: Record<string, string>; playbooks: Record<string, { name: string; text: string }[]>; knowledge: { name: string; text: string }[] } {
    const fw = this.framework(), agents = this.workspace().agents
    const config = FrameworkSchema.parse(JSON.parse(agentFiles(this.db, this.workspaceId).get('framework.json')!))
    return {
      config, rules: fw.rules, goals: fw.goals,
      instructions: Object.fromEntries(agents.map((a) => [a.id, fw.instructions(a.id)])),
      playbooks: Object.fromEntries(agents.map((a) => [a.id, fw.playbooks(a.id).map((p) => ({ name: p.name, text: p.text }))])),
      knowledge: fw.knowledgeFiles()
    }
  }

  saveFramework(patch: { config?: Partial<Framework>; rules?: string; goals?: string; instruction?: { agentId: string; text: string }; playbook?: { agentId: string; name: string; text: string }; deletePlaybook?: { agentId: string; name: string }; knowledge?: { name: string; text: string }; deleteKnowledge?: string }): void {
    this.framework()
    const files = agentFiles(this.db, this.workspaceId)
    if (patch.config) files.put('framework.json', JSON.stringify(FrameworkSchema.parse({ ...JSON.parse(files.get('framework.json')!), ...patch.config }), null, 2))
    if (patch.rules !== undefined) files.put('rules.md', `${patch.rules.trim()}\n`)
    if (patch.goals !== undefined) files.put('goals.md', `${patch.goals.trim()}\n`)
    const known = (id: string): boolean => this.workspace().agents.some((a) => a.id === id)
    if (patch.instruction && known(patch.instruction.agentId)) files.put(`agents/${patch.instruction.agentId}.md`, `${patch.instruction.text.trim()}\n`)
    if (patch.playbook && known(patch.playbook.agentId)) files.put(`playbooks/${patch.playbook.agentId}/${fileSlug(patch.playbook.name)}.md`, `${patch.playbook.text.trim()}\n`)
    if (patch.deletePlaybook && known(patch.deletePlaybook.agentId)) files.remove(`playbooks/${patch.deletePlaybook.agentId}/${fileSlug(patch.deletePlaybook.name)}.md`)
    if (patch.deleteKnowledge) files.remove(`knowledge/${fileSlug(patch.deleteKnowledge.replace(/\.md$/, ''))}.md`)
    if (patch.knowledge) files.put(`knowledge/${fileSlug(patch.knowledge.name.replace(/\.md$/, ''))}.md`, `${patch.knowledge.text.trim()}\n`)
  }

  // Builds the dashboard report and keeps it with a date in its name. It becomes a file only if the owner opens it.
  writeDashboard(): { html: string; path: string } {
    const html = renderDashboard(this.dashboard())
    const path = `reports/dashboard-${new Date().toLocaleDateString('en-CA')}.html`
    this.putDoc('', path, html)
    return { html, path }
  }

  framework(): LoadedFramework { return loadFramework(this.db, this.workspaceId, this.workspace().agents) }

  // ---- projects
  listProjects(): Project[] {
    return (this.db.prepare('select id from projects where ws_id = ? order by created_at, rowid').all(this.workspaceId) as { id: string }[])
      .map((r) => this.getProject(r.id)!)
  }

  getProject(id: string): Project | null { return readProject(this.db, this.workspaceId, id) }

  saveProject(p: Project): void {
    mkdirSync(this.projectDir(p.id), { recursive: true })
    writeProject(this.db, this.workspaceId, p)
  }

  createProject(name: string): Project {
    const base = slugify(name)
    let id = base, n = 2
    while (existsSync(this.projectDir(id)) || this.getProject(id)) id = `${base}-${n++}`
    const p: Project = { id, name: name.trim(), createdAt: now(), hasPlan: false, checklists: {} }
    this.saveProject(p)
    return p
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
    const next: Project = { ...p, name: plan.projectName, hasPlan: true, checklists, ...(plan.type ? { type: plan.type } : {}) }
    this.saveProject(next)
    if (!this.hasDoc(projectId, 'decisions.md')) this.putDoc(projectId, 'decisions.md', DECISIONS_HEAD)
    this.putDoc(projectId, 'brief.md', `# ${plan.projectName}\n\n${plan.type ? `Type: ${plan.type}\n\n` : ''}${plan.brief || plan.summary}\n`)
    if (plan.details) this.putDoc(projectId, 'brief-full.md', plan.details)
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
    let name = 'mission.md', n = 2
    while (this.hasDoc(projectId, `${agentId}/${name}`)) name = `mission-${n++}.md`
    this.writeIn(projectId, agentId, name, `${this.header(agentId, this.getProject(projectId)?.name ?? '')}${text}\n`)
    return `${agentId}/${name}`
  }

  // ---- names dictation should get right
  readWords(): string { return this.framework().words }
  saveWords(text: string): void { this.framework(); agentFiles(this.db, this.workspaceId).put('words.txt', text) }
  wordList(): string[] { return this.readWords().split(/[\s,;]+/).filter(Boolean) }

  // ---- tokens per day, for Analytics
  usage(): Record<string, number> {
    const rows = this.db.prepare('select day, tokens from usage where ws_id = ?').all(this.workspaceId) as { day: string; tokens: number }[]
    return Object.fromEntries(rows.map((r) => [r.day, r.tokens]))
  }

  addUsage(tokens: number, day = new Date().toLocaleDateString('en-CA')): void {
    this.db.prepare('insert into usage values (?, ?, ?) on conflict(ws_id, day) do update set tokens = tokens + excluded.tokens').run(this.workspaceId, day, tokens)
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
  events(projectId: string): ProjectEvent[] { return readEvents(this.db, this.workspaceId, projectId) }

  addEvent(projectId: string, e: Omit<ProjectEvent, 'ts'>): void { writeEvent(this.db, this.workspaceId, projectId, { ts: now(), ...e }) }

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
    if (action === 'skip' || action === 'revise') this.addDecision(projectId, 'Owner', `${action === 'skip' ? 'Skipped' : 'Asked to revise'} ${stepId} ${s.title}: ${why}`)
    const steps = p.checklists[agentId]
    if (action === 'reopen') this.deleteDoc(projectId, `${agentId}/summary.md`)
    else if (action !== 'revise' && steps.every((x) => !x.required || x.state !== 'todo') && !this.hasDoc(projectId, `${agentId}/summary.md`)) this.writeStepSummary(p, agentId)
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
    this.deleteDoc(projectId, `${agentId}/summary.md`)
    this.writeDocs(p)
    this.addEvent(projectId, { type: 'add-step', stepId: id, text: title.trim() })
    return p
  }

  // ---- documents: a short one to start from, long ones for detail. Paths like brief.md or scout/summary.md.
  getDoc(projectId: string, path: string): string | null {
    const r = this.db.prepare('select text from documents where ws_id = ? and project_id = ? and path = ?').get(this.workspaceId, projectId, path) as { text: string } | undefined
    return r ? r.text : null
  }

  hasDoc(projectId: string, path: string): boolean { return this.getDoc(projectId, path) !== null }

  // The time of a document moves only when its text really changes.
  putDoc(projectId: string, path: string, text: string): void {
    this.db.prepare(`insert into documents values (?, ?, ?, ?, ?, ?) on conflict(ws_id, project_id, path)
      do update set text = excluded.text, updated_at = excluded.updated_at where text <> excluded.text`)
      .run(this.workspaceId, projectId, path, text, now(), now())
  }

  deleteDoc(projectId: string, path: string): void {
    this.db.prepare('delete from documents where ws_id = ? and project_id = ? and path = ?').run(this.workspaceId, projectId, path)
  }

  // Documents changed after a moment, so an agent can be told what is new since it last answered.
  docsChangedSince(projectId: string, ts: string): string[] {
    return (this.db.prepare("select path from documents where ws_id = ? and project_id = ? and updated_at > ? and path <> 'INDEX.md' order by path").all(this.workspaceId, projectId, ts) as { path: string }[]).map((r) => r.path)
  }

  // Lines that hold the words, across every project of this workspace.
  searchDocs(query: string, limit = 20): { projectId: string; path: string; line: string }[] {
    const needle = query.trim().toLowerCase()
    if (!needle) return []
    const rows = this.db.prepare("select project_id, path, text from documents where ws_id = ? and project_id <> '' and path <> 'INDEX.md' order by updated_at desc").all(this.workspaceId) as { project_id: string; path: string; text: string }[]
    const out: { projectId: string; path: string; line: string }[] = []
    for (const r of rows) {
      for (const line of r.text.split('\n')) {
        if (out.length >= limit) return out
        if (line.toLowerCase().includes(needle)) out.push({ projectId: r.project_id, path: r.path, line: line.trim().slice(0, 200) })
      }
    }
    return out
  }

  // Writes a copy of a project's documents as ordinary files, only when the owner asks.
  exportDocs(projectId: string, folder: string): number {
    const docs = this.listDocs(projectId)
    for (const name of docs) {
      const file = join(folder, ...name.split('/'))
      mkdirSync(dirname(file), { recursive: true })
      writeFileSync(file, this.readDoc(projectId, name), 'utf8')
    }
    return docs.length
  }

  private writeIn(projectId: string, folder: string, name: string, text: string): void {
    this.putDoc(projectId, `${folder}/${name}`, text)
    const p = this.getProject(projectId)
    if (p) this.writeIndex(p)
  }

  // plan.md (ticked checklist) and status.md (where we are) are rebuilt after every change.
  writeDocs(p: Project): void {
    const agents = orderAgents(this.workspace().agents, p).filter((a) => p.checklists[a.id])
    const box = { todo: ' ', done: 'x', skipped: '-' }
    const plan = [`# ${p.name}`, '']
    for (const a of agents) plan.push(`## ${a.name}`, '', ...p.checklists[a.id].map((s) => `- [${box[s.state]}] ${s.id} ${s.title}${s.required ? '' : ' (optional)'}`), '')
    this.putDoc(p.id, 'plan.md', plan.join('\n'))
    const { done, total, pct } = progress(p)
    const current = agents.find((a) => !p.side?.includes(a.id) && p.checklists[a.id].some((s) => s.state === 'todo'))
    const step = current && p.checklists[current.id].find((s) => s.state === 'todo')
    const where = current && step ? `Now: ${current.name}, ${step.id} ${step.title}` : 'All steps are closed.'
    this.putDoc(p.id, 'status.md', `# Where we are\n\n${pct}% (${done} of ${total} steps)\n${where}\n`)
    this.writeIndex(p)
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
    this.writeIn(p.id, agentId, 'summary.md', this.header(agentId, p.name) + lines.join('\n'))
    this.addEvent(p.id, { type: 'handoff', text: `${agent.name} finished; notes passed on` })
  }

  writeAgentHandoff(projectId: string, agentId: string, summary: string, report: string, decisions = ''): void {
    const agent = this.workspace().agents.find((x) => x.id === agentId)
    const name = agent?.name ?? agentId, p = this.getProject(projectId)
    if (summary) this.writeIn(projectId, agentId, 'summary.md', `${this.header(agentId, p?.name ?? '')}# Summary from ${name}\n\n${summary}\n`)
    // Never overwrite a report the agent saved itself during the work.
    if (report && !this.hasDoc(projectId, `${agentId}/report.md`)) this.writeIn(projectId, agentId, 'report.md', `${this.header(agentId, p?.name ?? '')}${report}\n`)
    for (const line of decisions.split('\n').map((l) => l.replace(/^[-*]\s*/, '').trim()).filter(Boolean)) this.addDecision(projectId, name, line)
  }

  // The first lines of a file an agent leaves: who wrote it, for which project, when.
  private header(agentId: string, project: string): string { return `---\nagent: ${agentId}\nproject: ${project}\nupdated: ${new Date().toLocaleDateString('en-CA')}\n---\n\n` }

  addDecision(projectId: string, who: string, text: string): void {
    const cur = this.getDoc(projectId, 'decisions.md') ?? DECISIONS_HEAD
    this.putDoc(projectId, 'decisions.md', `${cur.replace(/\s*$/, '\n')}- [${who}, ${new Date().toLocaleDateString('en-CA')}] ${text}\n`)
    const p = this.getProject(projectId)
    if (p) this.writeIndex(p)
  }

  readSummaries(projectId: string, agentIds?: string[]): string {
    const ids = agentIds ?? this.workspace().agents.map((a) => a.id)
    return ids.map((id) => this.getDoc(projectId, `${id}/summary.md`)).filter(Boolean).join('\n\n')
  }

  // Every document of a project: the common ones first, then each agent's.
  listDocs(projectId: string): string[] {
    if (!this.getProject(projectId)) return []
    const all = (this.db.prepare('select path from documents where ws_id = ? and project_id = ?').all(this.workspaceId, projectId) as { path: string }[]).map((r) => r.path)
    const rank = (p: string): number => (TOP_DOCS.includes(p) ? TOP_DOCS.indexOf(p) : p.includes('/') ? TOP_DOCS.length + 1 : TOP_DOCS.length)
    return all.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b))
  }

  readDoc(projectId: string, name: string): string { return this.getDoc(projectId, name) ?? '' }

  // INDEX.md: one small table of every document and attachment, who owns it and what it holds. Agents read this to find things.
  writeIndex(p: Project): void {
    const agents = this.workspace().agents
    const dir = this.projectDir(p.id)
    const what: Record<string, string> = {
      'brief.md': 'Short brief: read first', 'brief-full.md': 'Everything else learned about the project', 'decisions.md': 'Decisions so far, one line each',
      'status.md': 'Where we are now', 'plan.md': 'Checklist per agent, ticked', 'notes.md': "The owner's own notes"
    }
    const times = new Map((this.db.prepare('select path, updated_at from documents where ws_id = ? and project_id = ?').all(this.workspaceId, p.id) as { path: string; updated_at: string }[]).map((r) => [r.path, r.updated_at]))
    const rows = this.listDocs(p.id).filter((f) => f !== 'INDEX.md').map((f) => {
      const [first, second] = f.split('/')
      const owner = second ? agents.find((a) => a.id === first)?.name ?? first : f === 'notes.md' ? 'Owner' : 'App'
      const label = second ? (second === 'summary.md' ? 'Short summary: read this first' : second === 'report.md' ? 'Full report: open only if needed' : second.startsWith('mission') ? 'Side mission report' : 'Working document') : what[f] ?? 'Document'
      return `| ${label} | ${owner} | \`${f}\` | ${new Date(times.get(f)!).toLocaleDateString('en-CA')} |`
    })
    const files = existsSync(join(dir, 'files')) ? readdirSync(join(dir, 'files')).map((f) => `| Attachment from the owner (a file on disk) | Owner | \`files/${f}\` | |`) : []
    this.putDoc(p.id, 'INDEX.md', ['# Project map', '', `Project: ${p.name}${p.type ? ` (${p.type})` : ''}. Read a document only when a step needs it.`, '', '| What | Owner | Document | Updated |', '|---|---|---|---|', ...rows, ...files, ''].join('\n'))
  }

  // ---- a snapshot of everything, for the dashboard report
  dashboard(): DashboardData {
    const ws = this.workspace()
    const projects = this.listProjects().map((p) => ({ p, events: this.events(p.id) }))
    return buildDashboard({ workspace: ws, projects, sessions: this.listSessions(), usage: this.usage(), limits: this.getLimits() })
  }

  // A signed lead becomes a delivery project that starts from the same brief.
  startDelivery(fromId: string): Project {
    const from = this.getProject(fromId)
    if (!from) throw new Error('PROJECT_NOT_FOUND')
    const next = this.createProject(`${from.name} delivery`)
    const copy = (name: string): string => this.readDoc(fromId, name)
    const extra = ['closure/summary.md', 'closure/devis.md', 'scout/summary.md'].map((n) => ({ n, t: copy(n) })).filter((x) => x.t).map((x) => `\n\n## From ${x.n}\n\n${x.t}`).join('')
    this.putDoc(next.id, 'brief.md', copy('brief.md') || `# ${next.name}\n`)
    this.putDoc(next.id, 'brief-full.md', `${copy('brief-full.md')}${extra}`.trim())
    this.addEvent(next.id, { type: 'plan', text: `Started from ${from.name}` })
    this.writeIndex(next)
    return next
  }

  // ---- what a reply changed, so it can be taken back
  saveUndo(messageId: string, changes: Change[]): void {
    this.db.prepare('insert into undo values (?, ?) on conflict(message_id) do update set changes = excluded.changes').run(messageId, JSON.stringify(changes))
  }

  getUndo(messageId: string): Change[] {
    const r = this.db.prepare('select changes from undo where message_id = ?').get(messageId) as { changes: string } | undefined
    return r ? (JSON.parse(r.changes) as Change[]) : []
  }

  // ---- plan usage limits reported by the engine
  getLimits(): Record<string, { utilization: number; resetsAt?: number }> {
    const rows = this.db.prepare('select * from limits').all() as { kind: string; utilization: number; resets_at: number | null }[]
    return Object.fromEntries(rows.map((r) => [r.kind, { utilization: r.utilization, ...(r.resets_at === null ? {} : { resetsAt: r.resets_at }) }]))
  }

  saveLimit(kind: string, v: { utilization: number; resetsAt?: number }): void {
    this.db.prepare('insert into limits values (?, ?, ?) on conflict(kind) do update set utilization = excluded.utilization, resets_at = excluded.resets_at').run(kind, v.utilization, v.resetsAt ?? null)
  }

  // ---- notes
  readNotes(projectId: string): string { return this.getDoc(projectId, 'notes.md') ?? '' }

  saveNotes(projectId: string, text: string): void {
    if (!this.getProject(projectId)) throw new Error('PROJECT_NOT_FOUND')
    this.putDoc(projectId, 'notes.md', text)
  }

  // ---- sessions
  listSessions(filter: { agentId?: string; projectId?: string | null } = {}): SessionSummary[] {
    const where = ['ws_id = ?'], args: unknown[] = [this.workspaceId]
    if (filter.agentId) { where.push('agent_id = ?'); args.push(filter.agentId) }
    if (filter.projectId !== undefined) { where.push('project_id is ?'); args.push(filter.projectId) }
    const rows = this.db.prepare(`select s.*, (select count(*) from messages m where m.session_id = s.id) as message_count
      from sessions s where ${where.join(' and ')} order by updated_at desc`).all(...args) as Record<string, unknown>[]
    return rows.map((r) => {
      const { messages: _none, ...rest } = sessionFrom(r, [])
      return { ...rest, messageCount: r['message_count'] as number }
    })
  }

  getSession(id: string): Session | null { return readSession(this.db, this.workspaceId, id) }

  saveSession(s: Session): void {
    s.updatedAt = now()
    writeSession(this.db, s)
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
