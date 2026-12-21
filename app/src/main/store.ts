import { mkdirSync, readdirSync, readFileSync, writeFileSync, existsSync, rmSync, copyFileSync, statSync } from 'node:fs'
import { basename, extname, join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { ProjectSchema, SessionSchema, SettingsSchema, WorkspaceSchema } from '../shared/schema'
import type { Settings, ProjectEvent, StepActionName, Message, PlanProposal, Project, Session, SessionSummary, Step, Workspace } from '../shared/schema'
import { SEED_WORKSPACE } from '../shared/seed'
import type { FrameworkPack } from '../shared/frameworkSchema'
import { FrameworkPackSchema } from '../shared/frameworkSchema'
import { templateById } from '../shared/templates'
import type { AgentDef } from '../shared/schema'
import { buildDashboard, renderDashboard, type DashboardData } from '../shared/dashboard'
import { FrameworkSchema, type Framework } from '../shared/frameworkSchema'
import { FileKv, type Kv } from './kv'
import { exportPack, fileSlug, installPack, loadFramework, removeAgentFiles, type LoadedFramework } from './framework'
import { progress } from './prompts'
import { orderAgents } from '../shared/order'

export const newId = (): string => randomUUID().slice(0, 8)
const now = (): string => new Date().toISOString()

export function slugify(name: string): string {
  return name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'project'
}

// State (settings, workspaces, projects, steps, chats) lives in the key-value store, encrypted in production.
// Documents that agents read stay plain files: <root>/workspaces/<ws>/{framework/, projects/<id>/...}
export class DataStore {
  workspaceId: string

  constructor(readonly root: string, readonly kv: Kv = new FileKv(join(root, '_state')), workspaceId?: string, readonly seed: FrameworkPack = templateById('altio')) {
    this.workspaceId = workspaceId ?? this.settings().workspaceId
    this.ensureSeed()
  }

  private k(...parts: string[]): string { return ['ws', this.workspaceId, ...parts].join(':') }

  // ---- app settings and workspaces
  settings(): Settings {
    return SettingsSchema.parse(this.kv.get('settings') ?? {})
  }

  saveSettings(patch: Partial<Settings>): Settings {
    const next = SettingsSchema.parse({ ...this.settings(), ...patch })
    this.kv.set('settings', next)
    return next
  }

  listWorkspaces(): { id: string; name: string }[] {
    return this.kv.keys('ws:').filter((k) => k.endsWith(':workspace')).map((k) => k.split(':')[1])
      .map((id) => ({ id, name: WorkspaceSchema.parse(this.kv.get(`ws:${id}:workspace`)).name }))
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
    while (this.kv.get(`ws:${id}:workspace`) !== undefined) id = `${slugify(clean)}-${n++}`
    const colours = ['#5bd69a', '#f0b45a', '#ff8fb1', '#8fd3ff']
    const accent = colours[this.listWorkspaces().length % colours.length]
    mkdirSync(join(this.root, 'workspaces', id), { recursive: true })
    this.kv.set(`ws:${id}:workspace`, { ...SEED_WORKSPACE, id, name: clean, accent, framework: pack.id, agents: pack.agents })
    installPack(join(this.root, 'workspaces', id), pack)
    this.switchWorkspace(id)
    return id
  }

  private get wsDir(): string { return join(this.root, 'workspaces', this.workspaceId) }
  projectDir(id: string): string { return join(this.wsDir, 'projects', id) }

  private ensureSeed(): void {
    if (this.kv.get(this.k('workspace')) === undefined && this.workspaceId !== SEED_WORKSPACE.id) this.workspaceId = SEED_WORKSPACE.id
    mkdirSync(join(this.wsDir, 'projects'), { recursive: true })
    if (this.kv.get(this.k('workspace')) === undefined) {
      this.kv.set(this.k('workspace'), { ...SEED_WORKSPACE, framework: this.seed.id, agents: this.seed.agents })
      installPack(this.wsDir, this.seed)
    }
  }

  workspace(): Workspace { return WorkspaceSchema.parse(this.kv.get(this.k('workspace'))) }

  saveWorkspace(w: Workspace): void { this.kv.set(this.k('workspace'), WorkspaceSchema.parse(w)) }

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
    this.framework() // writes the new agent's instruction file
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
    removeAgentFiles(this.wsDir, id)
    return this.workspace()
  }

  exportFramework(): FrameworkPack { return exportPack(this.wsDir, this.workspace()) }

  // Everything the framework editor shows.
  frameworkView(): { dir: string; config: Framework; rules: string; goals: string; instructions: Record<string, string>; playbooks: Record<string, { name: string; text: string }[]>; knowledge: { name: string; text: string }[] } {
    const fw = this.framework(), agents = this.workspace().agents
    const config = FrameworkSchema.parse(JSON.parse(readFileSync(join(fw.dir, 'framework.json'), 'utf8')))
    return {
      dir: fw.dir, config, rules: fw.rules, goals: fw.goals,
      instructions: Object.fromEntries(agents.map((a) => [a.id, fw.instructions(a.id)])),
      playbooks: Object.fromEntries(agents.map((a) => [a.id, fw.playbooks(a.id).map((p) => ({ name: p.name, text: p.text }))])),
      knowledge: fw.knowledgeFiles()
    }
  }

  saveFramework(patch: { config?: Partial<Framework>; rules?: string; goals?: string; instruction?: { agentId: string; text: string }; playbook?: { agentId: string; name: string; text: string }; deletePlaybook?: { agentId: string; name: string }; knowledge?: { name: string; text: string } }): void {
    const dir = this.framework().dir
    if (patch.config) writeFileSync(join(dir, 'framework.json'), JSON.stringify(FrameworkSchema.parse({ ...JSON.parse(readFileSync(join(dir, 'framework.json'), 'utf8')), ...patch.config }), null, 2), 'utf8')
    if (patch.rules !== undefined) writeFileSync(join(dir, 'rules.md'), `${patch.rules.trim()}\n`, 'utf8')
    if (patch.goals !== undefined) writeFileSync(join(dir, 'goals.md'), `${patch.goals.trim()}\n`, 'utf8')
    const known = (id: string): boolean => this.workspace().agents.some((a) => a.id === id)
    if (patch.instruction && known(patch.instruction.agentId)) writeFileSync(join(dir, 'agents', `${patch.instruction.agentId}.md`), `${patch.instruction.text.trim()}\n`, 'utf8')
    if (patch.playbook && known(patch.playbook.agentId)) {
      mkdirSync(join(dir, 'playbooks', patch.playbook.agentId), { recursive: true })
      writeFileSync(join(dir, 'playbooks', patch.playbook.agentId, `${fileSlug(patch.playbook.name)}.md`), `${patch.playbook.text.trim()}\n`, 'utf8')
    }
    if (patch.deletePlaybook && known(patch.deletePlaybook.agentId)) rmSync(join(dir, 'playbooks', patch.deletePlaybook.agentId, `${fileSlug(patch.deletePlaybook.name)}.md`), { force: true })
    if (patch.knowledge) writeFileSync(join(dir, 'knowledge', `${fileSlug(patch.knowledge.name.replace(/\.md$/, ''))}.md`), `${patch.knowledge.text.trim()}\n`, 'utf8')
  }

  // Builds the dashboard report and saves it as a dated HTML file.
  writeDashboard(): { html: string; path: string } {
    const html = renderDashboard(this.dashboard())
    const dir = join(this.wsDir, 'reports')
    mkdirSync(dir, { recursive: true })
    const path = join(dir, `dashboard-${new Date().toLocaleDateString('en-CA')}.html`)
    writeFileSync(path, html, 'utf8')
    return { html, path }
  }

  framework(): LoadedFramework { return loadFramework(this.wsDir, this.workspace().agents) }

  // ---- projects
  listProjects(): Project[] {
    return this.kv.keys(this.k('project:'))
      .map((key) => ProjectSchema.parse(this.kv.get(key)))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  }

  getProject(id: string): Project | null {
    const v = this.kv.get(this.k('project', id))
    return v === undefined ? null : ProjectSchema.parse(v)
  }

  saveProject(p: Project): void {
    mkdirSync(this.projectDir(p.id), { recursive: true })
    this.kv.set(this.k('project', p.id), p)
  }

  createProject(name: string): Project {
    const base = slugify(name)
    let id = base, n = 2
    while (existsSync(this.projectDir(id)) || this.getProject(id)) id = `${base}-${n++}`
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
    const next: Project = { ...p, name: plan.projectName, hasPlan: true, checklists, ...(plan.type ? { type: plan.type } : {}) }
    this.saveProject(next)
    const dir = this.projectDir(projectId)
    if (!existsSync(join(dir, 'decisions.md'))) writeFileSync(join(dir, 'decisions.md'), '# Decisions\n\nOne line each: who, date, area, what was decided, why.\n\n', 'utf8')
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
    let name = 'mission.md', n = 2
    while (existsSync(join(this.projectDir(projectId), agentId, name))) name = `mission-${n++}.md`
    this.writeIn(projectId, agentId, name, `${this.header(agentId, this.getProject(projectId)?.name ?? '')}${text}\n`)
    return `${agentId}/${name}`
  }

  // ---- names dictation should get right
  readWords(): string { return this.framework().words }
  saveWords(text: string): void { writeFileSync(join(this.framework().dir, 'words.txt'), text, 'utf8') }
  wordList(): string[] { return this.readWords().split(/[\s,;]+/).filter(Boolean) }

  // ---- tokens per day, for Analytics
  usage(): Record<string, number> {
    return (this.kv.get(this.k('usage')) as Record<string, number> | undefined) ?? {}
  }

  addUsage(tokens: number, day = new Date().toLocaleDateString('en-CA')): void {
    const all = this.usage()
    this.kv.set(this.k('usage'), { ...all, [day]: (all[day] ?? 0) + tokens })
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
    return (this.kv.get(this.k('events', projectId)) as ProjectEvent[] | undefined) ?? []
  }

  addEvent(projectId: string, e: Omit<ProjectEvent, 'ts'>): void {
    this.kv.set(this.k('events', projectId), [...this.events(projectId), { ts: now(), ...e }])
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
    if (action === 'skip' || action === 'revise') this.addDecision(projectId, 'Owner', `${action === 'skip' ? 'Skipped' : 'Asked to revise'} ${stepId} ${s.title}: ${why}`)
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
  summaryPath(projectId: string, agentId: string): string { return join(this.projectDir(projectId), agentId, 'summary.md') }

  private writeIn(projectId: string, folder: string, name: string, text: string): void {
    const dir = join(this.projectDir(projectId), folder)
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, name), text, 'utf8')
    const p = this.getProject(projectId)
    if (p) this.writeIndex(p)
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
    if (report && !existsSync(join(this.projectDir(projectId), agentId, 'report.md'))) this.writeIn(projectId, agentId, 'report.md', `${this.header(agentId, p?.name ?? '')}${report}\n`)
    for (const line of decisions.split('\n').map((l) => l.replace(/^[-*]\s*/, '').trim()).filter(Boolean)) this.addDecision(projectId, name, line)
  }

  // The first lines of a file an agent leaves: who wrote it, for which project, when.
  private header(agentId: string, project: string): string { return `---\nagent: ${agentId}\nproject: ${project}\nupdated: ${new Date().toLocaleDateString('en-CA')}\n---\n\n` }

  addDecision(projectId: string, who: string, text: string): void {
    const f = join(this.projectDir(projectId), 'decisions.md')
    if (!existsSync(f)) writeFileSync(f, '# Decisions\n\nOne line each: who, date, area, what was decided, why.\n\n', 'utf8')
    writeFileSync(f, `${readFileSync(f, 'utf8').replace(/\s*$/, '\n')}- [${who}, ${new Date().toLocaleDateString('en-CA')}] ${text}\n`, 'utf8')
    if (this.getProject(projectId)) this.writeIndex(this.getProject(projectId)!)
  }

  readSummaries(projectId: string, agentIds?: string[]): string {
    const ids = agentIds ?? this.workspace().agents.map((a) => a.id)
    return ids.map((id) => this.summaryPath(projectId, id)).filter(existsSync).map((f) => readFileSync(f, 'utf8')).join('\n\n')
  }

  // Every document of a project, by path relative to its folder.
  listDocs(projectId: string): string[] {
    if (!this.getProject(projectId)) return []
    const dir = this.projectDir(projectId)
    const top = ['INDEX.md', 'brief.md', 'brief-full.md', 'decisions.md', 'status.md', 'plan.md', 'notes.md'].filter((f) => existsSync(join(dir, f)))
    const sub = readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory() && d.name !== 'files').flatMap((d) => readdirSync(join(dir, d.name)).filter((f) => f.endsWith('.md')).sort().map((f) => `${d.name}/${f}`))
    return [...top, ...sub]
  }

  readDoc(projectId: string, name: string): string {
    return this.listDocs(projectId).includes(name) ? readFileSync(join(this.projectDir(projectId), name), 'utf8') : ''
  }

  // INDEX.md: one small table of every file, who owns it and what it holds. Agents read this to find things.
  writeIndex(p: Project): void {
    const agents = this.workspace().agents
    const dir = this.projectDir(p.id)
    const what: Record<string, string> = {
      'brief.md': 'Short brief: read first', 'brief-full.md': 'Everything else learned about the project', 'decisions.md': 'Decisions so far, one line each',
      'status.md': 'Where we are now', 'plan.md': 'Checklist per agent, ticked', 'notes.md': "The owner's own notes"
    }
    const rows = this.listDocs(p.id).filter((f) => f !== 'INDEX.md').map((f) => {
      const [first, second] = f.split('/')
      const owner = second ? agents.find((a) => a.id === first)?.name ?? first : f === 'notes.md' ? 'Owner' : 'App'
      const label = second ? (second === 'summary.md' ? 'Short summary: read this first' : second === 'report.md' ? 'Full report: open only if needed' : second.startsWith('mission') ? 'Side mission report' : 'Working file') : what[f] ?? 'Document'
      const day = statSync(join(dir, f)).mtime.toLocaleDateString('en-CA')
      return `| ${label} | ${owner} | \`${f}\` | ${day} |`
    })
    const files = existsSync(join(dir, 'files')) ? readdirSync(join(dir, 'files')).map((f) => `| Attachment from the owner | Owner | \`files/${f}\` | |`) : []
    writeFileSync(join(dir, 'INDEX.md'), ['# Project map', '', `Project: ${p.name}${p.type ? ` (${p.type})` : ''}. Open a file only when a step needs it.`, '', '| What | Owner | File | Updated |', '|---|---|---|---|', ...rows, ...files, ''].join('\n'), 'utf8')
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
    writeFileSync(join(this.projectDir(next.id), 'brief.md'), copy('brief.md') || `# ${next.name}\n`, 'utf8')
    writeFileSync(join(this.projectDir(next.id), 'brief-full.md'), `${copy('brief-full.md')}${extra}`.trim(), 'utf8')
    this.addEvent(next.id, { type: 'plan', text: `Started from ${from.name}` })
    this.writeIndex(next)
    return next
  }

  // ---- plan usage limits reported by the engine
  getLimits(): Record<string, { utilization: number; resetsAt?: number }> {
    return (this.kv.get('limits') as Record<string, { utilization: number; resetsAt?: number }> | undefined) ?? {}
  }

  saveLimit(kind: string, v: { utilization: number; resetsAt?: number }): void {
    this.kv.set('limits', { ...this.getLimits(), [kind]: v })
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
    return this.kv.keys(this.k('session:'))
      .map((key) => SessionSchema.parse(this.kv.get(key)))
      .filter((s) => (filter.agentId ? s.agentId === filter.agentId : true) && (filter.projectId === undefined ? true : s.projectId === filter.projectId))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map(({ messages, ...rest }) => ({ ...rest, messageCount: messages.length }))
  }

  getSession(id: string): Session | null {
    const v = this.kv.get(this.k('session', id))
    return v === undefined ? null : SessionSchema.parse(v)
  }

  saveSession(s: Session): void {
    s.updatedAt = now()
    this.kv.set(this.k('session', s.id), s)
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
