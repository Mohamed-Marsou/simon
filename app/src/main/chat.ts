import { existsSync, mkdirSync } from 'node:fs'
import type { AgentDef, Session, Message, Project, StepActionName } from '../shared/schema'
import { newId, type DataStore } from './store'
import { approvalTitle, describeTool, type Engine } from './engine'
import { buildSystemPrompt, toolsFor, splitHandoff, HANDOFF_PROMPT, KICKOFF, type PromptInput } from './prompts'
import { extractPlan } from './plan'
import { isStatusQuestion, statusAnswer } from './status'

export type ChatEvent =
  | { type: 'start'; sessionId: string }
  | { type: 'delta'; sessionId: string; text: string }
  | { type: 'tool'; sessionId: string; summary: string }
  | { type: 'done'; sessionId: string }
  | { type: 'error'; sessionId: string; error: string }
  | { type: 'approval'; approval: PendingApproval }
  | { type: 'approval-closed'; id: string }
  | { type: 'limits' }
  | { type: 'handover'; sessionId: string | null; agentId: string | null; projectId: string; text: string }

const CONTEXT_WINDOW = 200_000

export interface PendingApproval { id: string; sessionId: string; agentName: string; tool: string; title: string; detail: string }

export class ChatService {
  private running = new Map<string, AbortController>()
  private pending = new Map<string, { info: PendingApproval; resolve: (ok: boolean) => void }>()
  constructor(private store: DataStore, private engine: Engine, private emit: (e: ChatEvent) => void) {}

  isRunning(sessionId: string): boolean { return this.running.has(sessionId) }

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
    return this.store.workspace().agents.map((a) => a.id).filter((id) => existsSync(this.store.summaryPath(projectId, id)))
  }

  // The finished agent writes a short summary and a full report; then the next agent gets a fresh session.
  async handover(projectId: string, fromAgentId: string | null): Promise<void> {
    if (fromAgentId) await this.writeHandoff(projectId, fromAgentId)
    const project = this.store.getProject(projectId)
    if (!project) return
    const done = new Set(this.summarised(projectId))
    const next = this.store.workspace().agents.find((a) => !done.has(a.id) && project.checklists[a.id]?.some((s) => s.state === 'todo'))
    if (!next) {
      this.emit({ type: 'handover', sessionId: null, agentId: null, projectId, text: `${project.name}: every stage is finished.` })
      return
    }
    const session = this.store.createSession(next.id, projectId, `${next.name}: ${project.name}`)
    this.emit({ type: 'handover', sessionId: session.id, agentId: next.id, projectId, text: `Now with ${next.name}.` })
    if (!this.store.framework().autoStart) return
    try { await this.send(session.id, KICKOFF) } catch (e) { this.emit({ type: 'error', sessionId: session.id, error: (e as Error).message }) }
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
      const { summary, report } = splitHandoff(text)
      this.store.writeAgentHandoff(projectId, agentId, summary, report)
    } catch (e) {
      this.emit({ type: 'error', sessionId: last.id, error: (e as Error).message })
    } finally {
      this.running.delete(last.id)
    }
  }

  // What goes into an agent's instructions: short files are pasted, long ones are only listed.
  private promptFor(agent: AgentDef, project: Project | null, note?: string): PromptInput {
    const fw = this.store.framework()
    const cap = (t: string, n: number, path: string): string => (t.length > n ? `${t.slice(0, n)}… (more in ${path})` : t)
    const input: PromptInput = { workspace: this.store.workspace(), agent, project, projects: this.store.listProjects(), rules: fw.rules, role: fw.role(agent), note }
    const master = agent.id === 'master'
    if (master) Object.assign(input, { goals: fw.goals, interview: fw.interview, projectTypes: fw.projectTypes })
    else input.reportSections = fw.reportSections
    if (!project) return input
    const docs = this.store.listDocs(project.id)
    const reads = (fw.reads[agent.id] ?? []).map((id) => `summaries/${id}.md`)
    input.brief = cap(this.store.readDoc(project.id, 'brief.md'), fw.briefChars, 'brief.md')
    if (master) input.status = this.store.readDoc(project.id, 'status.md')
    input.summaries = reads.filter((d) => docs.includes(d)).map((d) => cap(this.store.readDoc(project.id, d), fw.summaryChars, d)).join('\n\n')
    input.files = docs.filter((d) => d === 'brief-full.md' || d === 'notes.md' || d.startsWith('reports/') || (d.startsWith('summaries/') && !reads.includes(d)))
    return input
  }

  // Things waiting on the owner that live in session files.
  inbox(): { kind: 'plan' | 'memory'; sessionId: string; agentId: string; title: string; detail: string }[] {
    const limit = this.store.workspace().memoryLimit
    const items: ReturnType<ChatService['inbox']> = []
    for (const s of this.store.listSessions()) {
      const full = this.store.getSession(s.id)!
      const plan = full.messages.find((m) => m.planState === 'pending')?.plan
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
    const clean = text.trim()
    if (!clean) return
    if (this.running.has(sessionId)) throw new Error('SESSION_BUSY')
    const session = this.store.getSession(sessionId)
    if (!session) throw new Error('SESSION_NOT_FOUND')
    const ws = this.store.workspace()
    const agent = ws.agents.find((a) => a.id === session.agentId)
    if (!agent) throw new Error('AGENT_NOT_FOUND')
    const project = session.projectId ? this.store.getProject(session.projectId) : null

    const fw = this.store.framework()
    if (!isStatusQuestion(clean) && this.running.size >= fw.maxParallel) throw new Error('TOO_MANY_RUNNING')

    this.store.addMessage(sessionId, { role: 'user', text: clean })
    if (session.messages.length === 0) {
      const s = this.store.getSession(sessionId)!
      s.title = clean.length > 44 ? `${clean.slice(0, 44)}…` : clean
      this.store.saveSession(s)
    }

    if (isStatusQuestion(clean)) {
      this.store.addMessage(sessionId, { role: 'assistant', text: statusAnswer(ws, this.store.listProjects(), session.projectId), chip: 'From your files' })
      this.emit({ type: 'done', sessionId })
      return
    }

    const ctl = new AbortController()
    this.running.set(sessionId, ctl)
    this.emit({ type: 'start', sessionId })
    let answer = ''
    let usage: { output: number; context: number } | null = null
    let sdkId: string | undefined
    const cwd = project ? this.store.projectDir(project.id) : this.store.root
    mkdirSync(cwd, { recursive: true })
    try {
      await this.engine.run({
        prompt: clean,
        systemPrompt: buildSystemPrompt(this.promptFor(agent, project, session.handoffNote)),
        model: fw.models[agent.id],
        cwd,
        resume: session.sdkSessionId,
        tools: toolsFor(agent),
        signal: ctl.signal,
        askPermission: (req) => this.ask(sessionId, agent.name, req.tool, req.input),
        onEvent: (e) => {
          if (e.type === 'text') { answer += e.text; this.emit({ type: 'delta', sessionId, text: e.text }) }
          else if (e.type === 'tool') { this.store.addMessage(sessionId, { role: 'tool', text: e.summary }); this.emit({ type: 'tool', sessionId, summary: e.summary }) }
          else if (e.type === 'usage') usage = { output: e.output, context: e.context }
          else if (e.type === 'sdk-session') sdkId = e.id
          else if (e.type === 'limits') { this.store.saveLimit(e.kind, { utilization: e.utilization, resetsAt: e.resetsAt }); this.emit({ type: 'limits' }) }
        }
      })
      this.finish(sessionId, answer, usage, sdkId)
      this.emit({ type: 'done', sessionId })
    } catch (err) {
      const aborted = ctl.signal.aborted
      this.finish(sessionId, answer + (aborted ? ' [stopped]' : ''), usage, sdkId)
      if (aborted) this.emit({ type: 'done', sessionId })
      else this.emit({ type: 'error', sessionId, error: (err as Error).message })
    } finally {
      this.running.delete(sessionId)
    }
  }

  private finish(sessionId: string, answer: string, usage: { output: number; context: number } | null, sdkId?: string): void {
    const s = this.store.getSession(sessionId)!
    const msg: Omit<Message, 'id' | 'ts'> = { role: 'assistant', text: answer.trim() }
    if (s.agentId === 'master') {
      const { plan, display } = extractPlan(msg.text, this.store.workspace().agents.map((a) => a.id))
      msg.text = display
      if (plan) { msg.plan = plan; msg.planState = 'pending'; msg.chip = 'Plan ready' }
    }
    if (msg.text || msg.plan) { s.messages.push({ id: newId(), ts: new Date().toISOString(), ...msg }) }
    if (usage) {
      s.tokens.input += usage.context
      s.tokens.output += usage.output
      s.memoryPct = Math.min(100, Math.round((usage.context / CONTEXT_WINDOW) * 100))
    }
    if (sdkId) s.sdkSessionId = sdkId
    this.store.saveSession(s)
  }
}
