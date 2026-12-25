import { mkdirSync } from 'node:fs'
import type { AgentDef, Session, Message, Project, StepActionName } from '../shared/schema'
import { newId, type DataStore } from './store'
import { approvalTitle, describeTool, type Engine } from './engine'
import { buildSystemPrompt, toolsFor, splitHandoff, HANDOFF_PROMPT, KICKOFF, missionPrompt, type PromptInput } from './prompts'
import { extractPlan, extractActions } from './plan'
import { decide } from './policy'
import { moveProject } from './move'
import { Recorder, revert, revertDocs, type Change } from './undo'
import { docTools } from './docs'
import { orderAgents } from '../shared/order'
import { slashCommand } from '../shared/skills'
import { addWork } from './history'
import { isStatusQuestion, statusAnswer } from './status'

export type ChatEvent =
  | { type: 'start'; sessionId: string }
  | { type: 'delta'; sessionId: string; text: string }
  | { type: 'tool'; sessionId: string; summary: string }
  | { type: 'skill'; sessionId: string; name: string } // a skill is now in use for this reply
  | { type: 'done'; sessionId: string }
  | { type: 'error'; sessionId: string; error: string }
  | { type: 'approval'; approval: PendingApproval }
  | { type: 'approval-closed'; id: string }
  | { type: 'limits' }
  | { type: 'dashboard' }
  | { type: 'reset'; sessionId: string } // what streamed so far was a step, not the answer
  | { type: 'mission'; projectId: string; sessionId: string; text: string }
  | { type: 'handover'; sessionId: string | null; agentId: string | null; projectId: string; text: string }

const CONTEXT_WINDOW = 200_000
// Typed or said on its own, these are done by the app itself, without asking an agent.
const UNDO = /^(please )?(undo|revert)( (that|this|it|the last (change|one|file|files)))?( please)?[.!]?$/i
const REDO = /^(please )?redo( (that|this|it|the last (change|one)))?( please)?[.!]?$/i
const UNDO_BLOCK = /```simon-undo[\s\S]*?```/

const outcome = (verb: string, r: { done: string[]; skipped: string[] }): string =>
  [r.done.length ? `${verb}: ${r.done.join(', ')}` : '', r.skipped.length ? `Left alone because it changed since: ${r.skipped.join(', ')}` : ''].filter(Boolean).join('\n\n')

export interface PendingApproval { id: string; sessionId: string; agentName: string; tool: string; title: string; detail: string }

export class ChatService {
  private running = new Map<string, AbortController>()
  private opening = new Set<string>()
  private pending = new Map<string, { info: PendingApproval; resolve: (ok: boolean) => void }>()
  constructor(private store: DataStore, private engine: Engine, private emit: (e: ChatEvent) => void) {}

  isRunning(sessionId: string): boolean { return this.running.has(sessionId) }
  busy(): number { return this.running.size }

  // A project cannot move while an agent is writing into its folder.
  move(projectId: string, toId: string, choices: Record<string, string>): Project {
    if ([...this.running.keys()].some((id) => this.store.getSession(id)?.projectId === projectId)) throw new Error('PROJECT_BUSY')
    return moveProject(this.store, projectId, toId, choices)
  }

  private cwdFor(projectId: string | null): string {
    return projectId && this.store.getProject(projectId) ? this.store.projectDir(projectId) : this.store.root
  }

  // The newest reply that changed files: in this chat, else in another chat about the same project.
  private lastChange(sessionId: string, state: 'done' | 'undone'): { sessionId: string; message: Message } | null {
    const here = this.store.getSession(sessionId)!
    const find = (ids: string[]): { sessionId: string; message: Message } | null => ids
      .flatMap((id) => this.store.getSession(id)!.messages.filter((m) => m.filesState === state).map((message) => ({ sessionId: id, message })))
      .sort((a, b) => a.message.ts.localeCompare(b.message.ts)).at(-1) ?? null
    return find([sessionId]) ?? find(this.store.listSessions({ projectId: here.projectId }).map((s) => s.id))
  }

  // Takes back (or puts back) what one reply did to files. `keep` are files that must not be touched.
  undo(sessionId: string, messageId: string, direction: 'undo' | 'redo', keep: string[] = []): { done: string[]; skipped: string[] } {
    const s = this.store.getSession(sessionId)
    const m = s?.messages.find((x) => x.id === messageId)
    if (!s || !m || m.filesState !== (direction === 'undo' ? 'done' : 'undone')) throw new Error('NOTHING_TO_UNDO')
    const changes = this.store.getUndo(messageId).filter((c) => !keep.includes(c.path))
    const result = revert(this.cwdFor(s.projectId), changes.filter((c) => !c.doc), direction)
    const pid = s.projectId
    if (pid && this.store.getProject(pid)) {
      const docs = revertDocs({ get: (p) => this.store.getDoc(pid, p), put: (p, t) => this.store.putDoc(pid, p, t), remove: (p) => this.store.deleteDoc(pid, p) }, changes.filter((c) => c.doc), direction)
      result.done.push(...docs.done); result.skipped.push(...docs.skipped)
    }
    if (result.done.length) {
      m.filesState = direction === 'undo' ? 'undone' : 'done'
      this.store.saveSession(s)
      if (s.projectId && this.store.getProject(s.projectId)) this.store.writeIndex(this.store.getProject(s.projectId)!)
    }
    return result
  }

  stopAll(): void { for (const id of [...this.running.keys()]) this.stop(id) }

  stop(sessionId: string): void {
    this.running.get(sessionId)?.abort()
    for (const [id, p] of this.pending) if (p.info.sessionId === sessionId) this.respond(id, false)
  }

  // Owner approves a proposed plan: it is written to the project (a new one unless the session has an empty draft).
  approvePlan(sessionId: string, messageId: string): Project {
    const s = this.store.getSession(sessionId)
    const m = s?.messages.find((x) => x.id === messageId)
    if (!s || !m?.plan || m.planState !== 'pending') throw new Error('NO_PENDING_PLAN')
    const draft = s.projectId ? this.store.getProject(s.projectId) : null
    const target = draft && !draft.hasPlan ? draft : this.store.createProject(m.plan.projectName)
    const project = this.store.applyPlan(target.id, m.plan)
    m.planState = 'approved'
    s.projectId = project.id
    this.store.saveSession(s)
    return project
  }

  rejectPlan(sessionId: string, messageId: string): void {
    const s = this.store.getSession(sessionId)
    const m = s?.messages.find((x) => x.id === messageId)
    if (!s || !m?.plan || m.planState !== 'pending') throw new Error('NO_PENDING_PLAN')
    m.planState = 'rejected'
    this.store.saveSession(s)
  }

  // Memory is filling up: ask the agent for a short note, then open a fresh session that starts from it.
  async freshSession(sessionId: string): Promise<Session> {
    const s = this.store.getSession(sessionId)
    if (!s) throw new Error('SESSION_NOT_FOUND')
    if (this.running.has(sessionId)) throw new Error('SESSION_BUSY')
    const ws = this.store.workspace()
    const agent = ws.agents.find((a) => a.id === s.agentId)!
    const project = s.projectId ? this.store.getProject(s.projectId) : null
    const model = this.store.framework().models[agent.id]
    let note = ''
    const ctl = new AbortController()
    this.running.set(sessionId, ctl)
    try {
      await this.engine.run({
        prompt: 'Write a handoff note for your next session: what was decided, what is open, and the next action. Under 150 words. Only the note.',
        systemPrompt: `You are ${agent.name}.`, cwd: project ? this.store.projectDir(project.id) : this.store.root,
        model, resume: s.sdkSessionId, tools: [], signal: ctl.signal, askPermission: async () => false,
        onEvent: (e) => { if (e.type === 'text') note += e.text }
      })
    } finally {
      this.running.delete(sessionId)
    }
    if (!note.trim()) throw new Error('NO_NOTE')
    const next = this.store.createSession(s.agentId, s.projectId, `${s.title} (continued)`)
    next.handoffNote = note.trim()
    next.messages.push({ id: newId(), role: 'tool', text: `Note from the last session: ${note.trim()}`, ts: new Date().toISOString() })
    this.store.saveSession(next)
    return next
  }

  // Confirming the last step of a stage passes the work to the next agent.
  stepAction(projectId: string, stepId: string, action: StepActionName, text?: string): Project {
    const before = new Set(this.summarised(projectId))
    const project = this.store.stepAction(projectId, stepId, action, text)
    const finished = this.summarised(projectId).find((id) => !before.has(id))
    if (finished) void this.handover(projectId, finished)
    return project
  }

  private summarised(projectId: string): string[] {
    return this.store.workspace().agents.map((a) => a.id).filter((id) => this.store.hasDoc(projectId, `${id}/summary.md`))
  }

  // The finished agent writes a short summary and a full report; then the next agent gets a fresh session.
  async handover(projectId: string, fromAgentId: string | null): Promise<void> {
    if (fromAgentId) await this.writeHandoff(projectId, fromAgentId)
    const project = this.store.getProject(projectId)
    if (!project) return
    const done = new Set(this.summarised(projectId))
    const next = orderAgents(this.store.workspace().agents, project).find((a) => !done.has(a.id) && !project.side?.includes(a.id) && project.checklists[a.id]?.some((s) => s.state === 'todo'))
    if (!next) {
      this.emit({ type: 'handover', sessionId: null, agentId: null, projectId, text: `${project.name}: every stage is finished.` })
      return
    }
    await this.openAgent(projectId, next)
  }

  private async openAgent(projectId: string, agent: AgentDef): Promise<void> {
    const project = this.store.getProject(projectId)!
    const session = this.store.createSession(agent.id, projectId, `${agent.name}: ${project.name}`)
    this.emit({ type: 'handover', sessionId: session.id, agentId: agent.id, projectId, text: `Now with ${agent.name}.` })
    if (!this.store.framework().autoStart || !project.checklists[agent.id]?.length) return
    try { await this.send(session.id, KICKOFF) } catch (e) { this.emit({ type: 'error', sessionId: session.id, error: (e as Error).message }) }
  }

  // Start what the master brain proposed: side missions first, then move the owner.
  async runActions(sessionId: string, messageId: string): Promise<void> {
    const s = this.store.getSession(sessionId)
    const m = s?.messages.find((x) => x.id === messageId)
    if (!s || !m?.actions || m.actionsState !== 'pending') throw new Error('NO_PENDING_ACTION')
    const project = s.projectId ? this.store.getProject(s.projectId) : null
    const { open, background, dashboard } = m.actions
    if (!project && (open || background.length)) throw new Error('NO_PROJECT')
    m.actionsState = 'done'
    this.store.saveSession(s)
    if (dashboard) { this.store.writeDashboard(); this.emit({ type: 'dashboard' }) }
    if (!project) return
    const agents = this.store.workspace().agents
    this.store.setFocus(project.id, open, background.map((b) => b.agent))
    const missions = background.map((b) => this.runMission(project.id, agents.find((a) => a.id === b.agent)!, b.task))
    const target = agents.find((a) => a.id === open)
    await Promise.all([...missions, target ? this.openAgent(project.id, target) : Promise.resolve()])
  }

  dismissActions(sessionId: string, messageId: string): void {
    const s = this.store.getSession(sessionId)
    const m = s?.messages.find((x) => x.id === messageId)
    if (!s || !m?.actions || m.actionsState !== 'pending') throw new Error('NO_PENDING_ACTION')
    m.actionsState = 'dismissed'
    this.store.saveSession(s)
  }

  private async runMission(projectId: string, agent: AgentDef, task: string): Promise<void> {
    const session = this.store.createSession(agent.id, projectId, `${agent.name}: side mission`)
    session.mission = { task, state: 'running', seen: false }
    this.store.saveSession(session)
    this.emit({ type: 'mission', projectId, sessionId: session.id, text: `${agent.name} is working in the background.` })
    let failed = false
    try { await this.send(session.id, missionPrompt(task)) } catch (e) { failed = true; this.emit({ type: 'error', sessionId: session.id, error: (e as Error).message }) }
    const done = this.store.getSession(session.id)!
    const answer = done.messages.filter((x) => x.role === 'assistant').at(-1)?.text ?? ''
    const ok = !failed && answer.length > 0 && !answer.endsWith('[stopped]')
    const file = ok ? this.store.writeMissionReport(projectId, agent.id, answer) : ''
    done.mission = { task, state: ok ? 'done' : 'failed', seen: false }
    this.store.saveSession(done)
    this.emit({ type: 'mission', projectId, sessionId: session.id, text: ok ? `${agent.name} finished: ${file}` : `${agent.name}'s side mission did not finish.` })
  }

  // A mission that was running when the app closed will never finish.
  closeStaleMissions(): void {
    for (const x of this.store.listSessions()) {
      if (x.mission?.state !== 'running' || this.running.has(x.id)) continue
      const s = this.store.getSession(x.id)!
      s.mission = { ...s.mission!, state: 'failed' }
      this.store.saveSession(s)
    }
  }

  markSeen(sessionId: string): void {
    const s = this.store.getSession(sessionId)
    if (!s?.mission || s.mission.seen || s.mission.state === 'running') return
    s.mission.seen = true
    this.store.saveSession(s)
  }

  private async writeHandoff(projectId: string, agentId: string): Promise<void> {
    const last = this.store.listSessions({ agentId, projectId }).find((s) => s.sdkSessionId)
    if (!last || this.running.has(last.id)) return // keep the checklist summary
    let text = ''
    const ctl = new AbortController()
    this.running.set(last.id, ctl)
    try {
      await this.engine.run({
        prompt: HANDOFF_PROMPT, systemPrompt: `You are the ${agentId} agent.`, cwd: this.store.projectDir(projectId),
        model: this.store.framework().models[agentId], resume: this.store.getSession(last.id)!.sdkSessionId, tools: [], signal: ctl.signal,
        askPermission: async () => false, onEvent: (e) => { if (e.type === 'text') text += e.text }
      })
      const { summary, report, decisions } = splitHandoff(text)
      this.store.writeAgentHandoff(projectId, agentId, summary, report, decisions)
    } catch (e) {
      this.emit({ type: 'error', sessionId: last.id, error: (e as Error).message })
    } finally {
      this.running.delete(last.id)
    }
  }

  // What goes into an agent's instructions: short files are pasted, long ones are only listed.
  // The skill the owner picked for a chat. It stays until it is picked away.
  setSkill(sessionId: string, name: string | null): void {
    const s = this.store.getSession(sessionId)
    if (!s) throw new Error('SESSION_NOT_FOUND')
    if (name && !this.store.framework().playbooks(s.agentId).some((p) => p.name === name)) throw new Error('NO_SKILL')
    if (name) s.skill = name; else delete s.skill
    this.store.saveSession(s)
  }

  private promptFor(agent: AgentDef, project: Project | null, note?: string): PromptInput {
    const fw = this.store.framework()
    const cap = (t: string, n: number, path: string): string => (t.length > n ? `${t.slice(0, n)}… (more in ${path})` : t)
    const input: PromptInput = {
      workspace: this.store.workspace(), agent, project, projects: this.store.listProjects(), rules: fw.rules, role: fw.role(agent), note,
      knowledge: fw.knowledgeFor(agent.id, 1500), playbooks: fw.playbooks(agent.id).map((p) => ({ name: p.name, path: p.path, summary: p.summary }))
    }
    if (agent.kind === 'master') Object.assign(input, { goals: fw.goals, interview: fw.interview, projectTypes: fw.projectTypes })
    else input.reportSections = fw.reportSections
    if (!project) return input
    const docs = this.store.listDocs(project.id)
    const reads = (fw.reads[agent.id] ?? []).map((id) => `${id}/summary.md`)
    input.brief = cap(this.store.readDoc(project.id, 'brief.md'), fw.briefChars, 'brief.md')
    if (agent.kind === 'master') input.status = this.store.readDoc(project.id, 'status.md')
    input.summaries = reads.filter((d) => docs.includes(d)).map((d) => cap(this.store.readDoc(project.id, d), fw.summaryChars, d)).join('\n\n')
    input.map = cap(this.store.readDoc(project.id, 'INDEX.md'), 2500, 'INDEX.md')
    return input
  }

  // What is different in the records since this agent last answered in this chat.
  private changedSince(session: Session): string {
    const last = session.messages.filter((m) => m.role === 'assistant').at(-1)?.ts
    if (!last || !session.projectId) return ''
    const docs = this.store.docsChangedSince(session.projectId, last)
    const events = this.store.events(session.projectId).filter((e) => e.ts > last).slice(-12).map((e) => `- ${e.text}`)
    return [docs.length ? `Documents: ${docs.join(', ')}` : '', ...events].filter(Boolean).join('\n')
  }

  // Things waiting on the owner that live in chats.
  inbox(): { kind: 'plan' | 'memory' | 'report'; sessionId: string; agentId: string; title: string; detail: string }[] {
    const limit = this.store.workspace().memoryLimit
    const items: ReturnType<ChatService['inbox']> = []
    for (const s of this.store.listSessions()) {
      const full = this.store.getSession(s.id)!
      const plan = full.messages.find((m) => m.planState === 'pending')?.plan
      if (s.mission && s.mission.state !== 'running' && !s.mission.seen) items.push({ kind: 'report', sessionId: s.id, agentId: s.agentId, title: s.mission.state === 'done' ? 'Report ready' : 'Side mission failed', detail: s.title })
      if (plan) items.push({ kind: 'plan', sessionId: s.id, agentId: s.agentId, title: `Plan waiting: ${plan.projectName}`, detail: s.title })
      if (s.memoryPct >= limit) items.push({ kind: 'memory', sessionId: s.id, agentId: s.agentId, title: `Memory ${s.memoryPct}% full`, detail: s.title })
    }
    return items
  }

  approvals(): PendingApproval[] { return [...this.pending.values()].map((p) => p.info) }

  respond(id: string, allow: boolean): void {
    const p = this.pending.get(id)
    if (!p) return
    this.pending.delete(id)
    p.resolve(allow)
    this.emit({ type: 'approval-closed', id })
  }

  private ask(sessionId: string, agentName: string, tool: string, input: Record<string, unknown>): Promise<boolean> {
    return new Promise((resolve) => {
      const info: PendingApproval = { id: newId(), sessionId, agentName, tool, title: approvalTitle(tool), detail: describeTool(tool, input).replace(/^\w+ (the web|a page|files?)?:? ?/i, '') || tool }
      this.pending.set(info.id, { info, resolve })
      this.emit({ type: 'approval', approval: info })
    })
  }

  async send(sessionId: string, text: string): Promise<void> {
    let clean = text.trim()
    if (!clean) return
    if (this.running.has(sessionId)) throw new Error('SESSION_BUSY')
    const found = this.store.getSession(sessionId)
    if (!found) throw new Error('SESSION_NOT_FOUND')
    let session = found
    const ws = this.store.workspace()
    const agent = ws.agents.find((a) => a.id === session.agentId)
    if (!agent) throw new Error('AGENT_NOT_FOUND')
    const project = session.projectId ? this.store.getProject(session.projectId) : null

    const fw = this.store.framework()
    const skills = fw.playbooks(agent.id)
    const command = slashCommand(clean)
    if (command && skills.some((p) => p.name === command.slug)) {
      this.setSkill(sessionId, command.slug)
      session = this.store.getSession(sessionId)!
      if (!command.rest) { this.emit({ type: 'done', sessionId }); return }
      clean = command.rest
    }
    const direction = UNDO.test(clean) ? 'undo' : REDO.test(clean) ? 'redo' : null
    if (!direction && !isStatusQuestion(clean) && this.running.size >= fw.maxParallel) throw new Error('TOO_MANY_RUNNING')

    this.store.addMessage(sessionId, { role: 'user', text: clean })
    if (session.messages.length === 0 && session.title === 'New session') {
      const s = this.store.getSession(sessionId)!
      s.title = clean.length > 44 ? `${clean.slice(0, 44)}…` : clean
      this.store.saveSession(s)
    }

    if (direction) {
      const last = this.lastChange(sessionId, direction === 'undo' ? 'done' : 'undone')
      const text = last ? outcome(direction === 'undo' ? 'Undone' : 'Redone', this.undo(last.sessionId, last.message.id, direction)) : `Nothing to ${direction} here.`
      this.store.addMessage(sessionId, { role: 'assistant', text, chip: 'Done by the app' })
      this.emit({ type: 'done', sessionId })
      return
    }

    if (isStatusQuestion(clean)) {
      this.store.addMessage(sessionId, { role: 'assistant', text: statusAnswer(ws, this.store.listProjects(), session.projectId), chip: 'From your files' })
      this.emit({ type: 'done', sessionId })
      return
    }

    const ctl = new AbortController()
    this.running.set(sessionId, ctl)
    this.emit({ type: 'start', sessionId })
    // For the statistics: how long you took since the last reply (a long break does not count) and how long this one takes.
    const began = Date.now()
    const before = session.messages.filter((m) => m.role === 'assistant').at(-1)?.ts
    const gap = before ? (began - Date.parse(before)) / 1000 : 0
    let toolCount = 0
    const record = (): void => addWork(this.store, {
      ref: newId(), projectId: project?.id ?? null, agentId: agent.id, title: session.title, started: new Date(began).toISOString(),
      you: gap > 0 && gap <= 1800 ? gap : 0, ai: (Date.now() - began) / 1000, messages: 1, tools: toolCount,
      tokens: usage ? usage.context + usage.output : 0, cost: 0
    })
    let answer = ''
    let usage: { output: number; context: number } | null = null
    let sdkId: string | undefined
    const cwd = project ? this.store.projectDir(project.id) : this.store.root
    mkdirSync(cwd, { recursive: true })
    const recorder = new Recorder(cwd)
    const chosen = skills.find((p) => p.name === session.skill)
    const used = new Set<string>()
    const noteSkill = (name: string): void => { used.add(name); this.emit({ type: 'skill', sessionId, name }) }
    if (chosen) noteSkill(chosen.name)
    const tools = docTools(this.store, project?.id ?? null)
    // An agent opens only its own skills, and each one it opens is shown to the owner.
    const docs = { ...tools, read: (path: string, other?: string): string => {
      const skill = /^playbooks\/([^/]+)\/(.+)\.md$/.exec(path)
      if (skill && skill[1] !== agent.id) throw new Error('That skill belongs to another agent.')
      const text = tools.read(path, other)
      if (skill) noteSkill(skill[2])
      return text
    } }
    const changes = (): Change[] => [...recorder.changes(), ...docs.changes()]
    const agentIds = ws.agents.map((a) => a.id)
    const verdictFor = (req: { tool: string; input: Record<string, unknown> }) => decide(req.tool, req.input, cwd, this.store.root, this.store.framework().freeResearch, agentIds)
    const earlier = session.messages.filter((m) => m.filesState === 'done').at(-1)
    const undoNote = earlier?.files ? `\n\nUNDO\nYour earlier reply created or changed: ${earlier.files.join(', ')}. If the owner says that was a mistake and wants it taken back, do not edit or delete anything yourself: put this empty block in your answer and the app restores it.\n\`\`\`simon-undo\n\`\`\`` : ''
    try {
      const run = this.engine.run({
        prompt: clean,
        systemPrompt: buildSystemPrompt({ ...this.promptFor(agent, project, session.handoffNote), changed: this.changedSince(session), activeSkill: chosen }) + undoNote,
        model: fw.models[agent.id],
        cwd,
        resume: session.sdkSessionId,
        tools: toolsFor(agent, fw.tools[agent.id]),
        docs,
        signal: ctl.signal,
        guard: (req) => {
          const verdict = ctl.signal.aborted ? 'deny' : verdictFor(req)
          if (verdict !== 'deny') recorder.before(req.tool, req.input)
          return verdict
        },
        askPermission: async (req) => {
          if (ctl.signal.aborted) return false
          const verdict = verdictFor(req)
          return verdict === 'ask' ? this.ask(sessionId, agent.name, req.tool, req.input) : verdict === 'allow'
        },
        onEvent: (e) => {
          if (ctl.signal.aborted) return // stopped: whatever still arrives is ignored
          if (e.type === 'text') { answer += e.text; this.emit({ type: 'delta', sessionId, text: e.text }) }
          else if (e.type === 'tool') {
            toolCount++
            // Short remarks before a tool ("Let me check…") belong with the steps, not in the answer.
            if (answer.trim() && answer.length < 300) { this.store.addMessage(sessionId, { role: 'tool', text: answer.trim() }); answer = ''; this.emit({ type: 'reset', sessionId }) }
            this.store.addMessage(sessionId, { role: 'tool', text: e.summary }); this.emit({ type: 'tool', sessionId, summary: e.summary }) }
          else if (e.type === 'usage') usage = { output: e.output, context: e.context }
          else if (e.type === 'sdk-session') sdkId = e.id
          else if (e.type === 'limits') { this.store.saveLimit(e.kind, { utilization: e.utilization, resetsAt: e.resetsAt }); this.emit({ type: 'limits' }) }
        }
      })
      // Stop must end the reply at once, without waiting for the engine to wind down.
      const stopped = new Promise<never>((_, reject) => ctl.signal.addEventListener('abort', () => reject(new Error('ABORTED')), { once: true }))
      await Promise.race([run, stopped])
      this.finish(sessionId, answer, usage, sdkId, changes(), earlier?.id, [...used])
      record()
      this.emit({ type: 'done', sessionId })
    } catch (err) {
      const aborted = ctl.signal.aborted
      this.finish(sessionId, answer + (aborted ? ' [stopped]' : ''), usage, sdkId, changes(), undefined, [...used])
      record()
      if (aborted) this.emit({ type: 'done', sessionId })
      else this.emit({ type: 'error', sessionId, error: (err as Error).message })
    } finally {
      this.running.delete(sessionId)
    }
  }

  private finish(sessionId: string, answer: string, usage: { output: number; context: number } | null, sdkId?: string, changes: Change[] = [], undoable?: string, skills: string[] = []): void {
    // The agent asked for its earlier files back. Files it has just written again stay.
    let undone = ''
    if (UNDO_BLOCK.test(answer)) {
      answer = answer.replace(UNDO_BLOCK, '')
      if (undoable) { try { undone = outcome('Undone', this.undo(sessionId, undoable, 'undo', changes.map((c) => c.path))) } catch { /* already undone */ } }
    }
    const s = this.store.getSession(sessionId)!
    const msg: Omit<Message, 'id' | 'ts'> = { role: 'assistant', text: answer.trim() }
    const ws = this.store.workspace()
    const me = ws.agents.find((x) => x.id === s.agentId)
    if (me && me.kind !== 'specialist') {
      let plan: Message['plan'] | null = null
      if (me.kind === 'master') {
        const got = extractPlan(msg.text, ws.agents.map((x) => x.id))
        plan = got.plan; msg.text = got.display
        if (plan) { msg.plan = plan; msg.planState = 'pending'; msg.chip = 'Plan ready' }
      }
      // The master brain may act on any agent; a lead only on its own team.
      const allowed = me.kind === 'master' ? ws.agents.map((x) => x.id) : ws.agents.filter((x) => x.parent === me.id).map((x) => x.id)
      const acted = extractActions(msg.text, allowed)
      msg.text = acted.display
      // Acting needs a project: one that exists, or the plan in this same answer. A dashboard needs none.
      const hasProject = Boolean(plan) || Boolean(s.projectId && this.store.getProject(s.projectId)?.hasPlan)
      if (acted.actions && (hasProject || (acted.actions.dashboard && !acted.actions.open && !acted.actions.background.length))) { msg.actions = acted.actions; msg.actionsState = 'pending' }
    }
    if (undone) msg.text = `${msg.text}\n\n${undone}`.trim()
    if (skills.length) msg.skills = skills
    const id = newId()
    if (changes.length) {
      this.store.saveUndo(id, changes)
      msg.files = changes.map((c) => c.path); msg.filesState = 'done'
    }
    if (msg.text || msg.plan || msg.actions || msg.files) { s.messages.push({ id, ts: new Date().toISOString(), ...msg }) }
    if (usage) {
      s.tokens.input += usage.context
      s.tokens.output += usage.output
      s.memoryPct = Math.min(100, Math.round((usage.context / CONTEXT_WINDOW) * 100))
      this.store.addUsage(usage.context + usage.output)
    }
    if (sdkId) s.sdkSessionId = sdkId
    this.store.saveSession(s)
  }
}
