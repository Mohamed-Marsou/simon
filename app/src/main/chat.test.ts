import { describe, it, expect, beforeEach } from 'vitest'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DataStore } from './store'
import { PIPELINE_PACK } from '../shared/templates'
import { ChatService, type ChatEvent } from './chat'
import { MockEngine } from './engine'
import { decide } from './policy'
import { buildSystemPrompt, KICKOFF } from './prompts'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'

const mk = (dir: string): DataStore => new DataStore(dir, undefined, undefined, PIPELINE_PACK)
let store: DataStore, events: ChatEvent[], chat: ChatService
beforeEach(() => { store = mk(mkdtempSync(join(tmpdir(), 'simon-chat-'))); events = []; chat = new ChatService(store, new MockEngine(), (e) => events.push(e)) })

describe('ChatService', () => {
  it('streams a reply, saves both messages, titles the session and tracks tokens', async () => {
    const s = store.createSession('scout', null)
    await chat.send(s.id, 'Find competitors for a dental clinic')
    const saved = store.getSession(s.id)!
    expect(saved.messages.map((m) => m.role)).toEqual(['user', 'assistant'])
    expect(saved.messages[1].text).toContain('Mock reply to: Find competitors')
    expect(saved.title).toBe('Find competitors for a dental clinic')
    expect(saved.tokens.input).toBe(1000); expect(saved.memoryPct).toBe(1)
    expect(events.map((e) => e.type)).toContain('delta'); expect(events.at(-1)!.type).toBe('done')
  })
  it('resumes the same engine session on the second message', async () => {
    const s = store.createSession('scout', null)
    await chat.send(s.id, 'one'); await chat.send(s.id, 'two')
    expect(store.getSession(s.id)!.sdkSessionId).toBe('mock-2')
  })
  it('can be stopped mid-reply and keeps what was said', async () => {
    const s = store.createSession('scout', null)
    const p = chat.send(s.id, 'slow please')
    await new Promise((r) => setTimeout(r, 100)); chat.stop(s.id); await p
    expect(events.at(-1)!.type).toBe('done'); expect(chat.isRunning(s.id)).toBe(false)
    expect(store.getSession(s.id)!.messages.at(-1)!.text).toContain('[stopped]')
  })
  it('refuses a second message while one is running', async () => {
    const s = store.createSession('scout', null)
    const p = chat.send(s.id, 'slow')
    await expect(chat.send(s.id, 'again')).rejects.toThrow('SESSION_BUSY')
    chat.stop(s.id); await p
  })
})

describe('approvals and limits', () => {
  beforeEach(() => { writeFileSync(join(store.framework().dir, 'framework.json'), JSON.stringify({ freeResearch: false })) })
  it('asks before a web search and continues when allowed', async () => {
    const s = store.createSession('scout', null)
    const p = chat.send(s.id, 'please search for clinics')
    await new Promise((r) => setTimeout(r, 50))
    const pending = chat.approvals(); expect(pending).toHaveLength(1)
    expect(pending[0]).toMatchObject({ tool: 'WebSearch', title: 'wants to search the web', agentName: 'Scout', detail: 'dental clinic online booking adoption' })
    chat.respond(pending[0].id, true); await p
    const msgs = store.getSession(s.id)!.messages
    expect(msgs.some((m) => m.role === 'tool' && m.text.includes('Searched the web'))).toBe(true)
    expect(chat.approvals()).toHaveLength(0)
  })
  it('respects a denial', async () => {
    const s = store.createSession('scout', null)
    const p = chat.send(s.id, 'search please')
    await new Promise((r) => setTimeout(r, 50)); chat.respond(chat.approvals()[0].id, false); await p
    const msgs = store.getSession(s.id)!.messages
    expect(msgs.some((m) => m.role === 'tool')).toBe(false); expect(msgs.at(-1)!.text).toContain('will not search')
  })
  it('denies waiting approvals when the reply is stopped', async () => {
    const s = store.createSession('scout', null)
    const p = chat.send(s.id, 'search please')
    await new Promise((r) => setTimeout(r, 50)); chat.stop(s.id); await p
    expect(chat.approvals()).toHaveLength(0)
  })
  it('stores plan limits from the engine', async () => {
    const s = store.createSession('scout', null); await chat.send(s.id, 'hi')
    expect(store.getLimits().five_hour.utilization).toBe(4); expect(store.getLimits().seven_day.utilization).toBe(11)
  })
})

describe('master brain interview and plan', () => {
  it('asks a question first, then proposes a plan the owner can approve', async () => {
    const s = store.createSession('master', null)
    await chat.send(s.id, 'I am making a website for a clinic')
    expect(store.getSession(s.id)!.messages.at(-1)!.text).toContain('Who books appointments')
    await chat.send(s.id, 'Reception books by phone')
    const last = store.getSession(s.id)!.messages.at(-1)!
    expect(last.plan?.projectName).toBe('Clinic website'); expect(last.planState).toBe('pending'); expect(last.text).not.toContain('simon-plan')
    expect(store.listProjects()).toHaveLength(0) // nothing is created before approval
    const project = chat.approvePlan(s.id, last.id)
    expect(project.name).toBe('Clinic website'); expect(project.hasPlan).toBe(true)
    expect(project.checklists.scout.map((x) => x.id)).toEqual(['SC-01', 'SC-02']); expect(project.checklists.skeptic[1].required).toBe(false)
    expect(store.getSession(s.id)!.projectId).toBe(project.id); expect(store.getSession(s.id)!.messages.at(-1)!.planState).toBe('approved')
    expect(() => chat.approvePlan(s.id, last.id)).toThrow('NO_PENDING_PLAN')
  })
  it('writes into an empty draft project instead of creating a second one', async () => {
    const draft = store.createProject('Working title')
    const s = store.createSession('master', draft.id)
    await chat.send(s.id, 'start'); await chat.send(s.id, 'go on')
    const project = chat.approvePlan(s.id, store.getSession(s.id)!.messages.at(-1)!.id)
    expect(project.id).toBe(draft.id); expect(store.listProjects()).toHaveLength(1); expect(project.name).toBe('Clinic website')
  })
  it('can reject a plan', async () => {
    const s = store.createSession('master', null)
    await chat.send(s.id, 'a'); await chat.send(s.id, 'b')
    const id = store.getSession(s.id)!.messages.at(-1)!.id
    chat.rejectPlan(s.id, id); expect(store.getSession(s.id)!.messages.at(-1)!.planState).toBe('rejected'); expect(store.listProjects()).toHaveLength(0)
  })
})

describe('buildSystemPrompt', () => {
  it('gives agents their checklist and the plan', () => {
    const st = mk(mkdtempSync(join(tmpdir(), 'simon-p-')))
    const w = st.workspace(); const p = st.createProject('Clinic')
    const planned = st.applyPlan(p.id, { projectName: 'Clinic', summary: 's', checklists: { skeptic: [{ title: 'Risks ranked', required: true }] } })
    const text = buildSystemPrompt({ workspace: w, agent: w.agents.find((a) => a.id === 'skeptic')!, project: planned, projects: [planned], rules: st.framework().rules, role: 'r' })
    expect(text).toContain('SK-01 [todo, required] Risks ranked'); expect(text).toContain('neutral')
  })
})

describe('handoffs', () => {
  it('starts a fresh session from a note and feeds it to the agent', async () => {
    const s = store.createSession('scout', null); await chat.send(s.id, 'hi')
    const next = await chat.freshSession(s.id)
    expect(next.handoffNote).toContain('Mock reply'); expect(next.messages[0].text).toContain('Note from the last session')
    expect(next.agentId).toBe('scout'); expect(next.sdkSessionId).toBeUndefined()
  })
  it('gives later agents the handoff notes of earlier ones', () => {
    const st = mk(mkdtempSync(join(tmpdir(), 'simon-h-')))
    const p = st.applyPlan(st.createProject('C').id, { projectName: 'C', summary: '', checklists: { scout: [{ title: 'A', required: true }] } })
    st.stepAction(p.id, 'SC-01', 'confirm')
    const w = st.workspace()
    const text = buildSystemPrompt({ workspace: w, agent: w.agents.find((a) => a.id === 'skeptic')!, project: p, projects: [p], rules: '', role: '', summaries: st.readSummaries(p.id), note: 'continue at SK-02' })
    expect(text).toContain('NOTES FROM EARLIER AGENTS'); expect(text).toContain('SC-01 A (confirmed)'); expect(text).toContain('continue at SK-02')
  })
  it('adds custom agents with unique ids and prefixes', () => {
    const w = store.addAgent('Scout', 'eye'); const a = w.agents.at(-1)!
    expect(a.id).toBe('scout-2'); expect(a.prefix).not.toBe('SC')
  })
})

describe('framework: folders, hand-over and low token use', () => {
  const approve = async (): Promise<string> => {
    const s = store.createSession('master', null)
    await chat.send(s.id, 'a'); await chat.send(s.id, 'b')
    return chat.approvePlan(s.id, store.getSession(s.id)!.messages.at(-1)!.id).id
  }
  const settle = (): Promise<unknown> => new Promise((r) => setTimeout(r, 600))
  const spy = (): { systemPrompt: string; prompt: string }[] => {
    const calls: { systemPrompt: string; prompt: string }[] = []
    const mock = new MockEngine()
    chat = new ChatService(store, { run: (a) => { calls.push(a); return mock.run(a) } }, (e) => events.push(e))
    return calls
  }

  it('writes the project folder on approval', async () => {
    const id = await approve()
    expect(store.listDocs(id)).toEqual(['INDEX.md', 'brief.md', 'brief-full.md', 'decisions.md', 'status.md', 'plan.md'])
    expect(store.readDoc(id, 'brief.md')).toContain('online booking')
    expect(store.readDoc(id, 'status.md')).toContain('Now: Scout, SC-01')
    expect(store.readDoc(id, '../../workspace.json')).toBe('')
  })
  it('opens the first agent, then hands over with a summary and a report', async () => {
    const calls = spy()
    const id = await approve()
    await chat.handover(id, null)
    expect(events.find((e) => e.type === 'handover')).toMatchObject({ agentId: 'scout' })
    expect(calls.at(-1)!.prompt).toBe(KICKOFF)
    chat.stepAction(id, 'SC-01', 'confirm'); chat.stepAction(id, 'SC-02', 'confirm')
    await settle()
    expect(store.readDoc(id, 'scout/summary.md')).toContain('Mock summary')
    expect(store.readDoc(id, 'scout/report.md')).toContain('Mock full report')
    expect(events.filter((e) => e.type === 'handover').at(-1)).toMatchObject({ agentId: 'skeptic' })
    expect(readFileSync(join(store.projectDir(id), 'plan.md'), 'utf8')).toContain('- [x] SC-01')
    const skeptic = calls.at(-1)!.systemPrompt
    expect(skeptic).toContain('Mock summary'); expect(skeptic).toContain('scout/report.md'); expect(skeptic).not.toContain('Mock full report')
  })
  it('gives an agent only the summaries on its reading list', async () => {
    const calls = spy()
    const id = await approve()
    store.writeAgentHandoff(id, 'scout', 'SECRET-SCOUT', '')
    await chat.send(store.createSession('designer', id).id, 'hello')
    expect(calls.at(-1)!.systemPrompt).not.toContain('SECRET-SCOUT')
    expect(calls.at(-1)!.systemPrompt).toContain('scout/summary.md')
  })
  it('seeds editable framework files and uses them', async () => {
    const calls = spy()
    const dir = store.framework().dir
    expect(existsSync(join(dir, 'agents', 'scout.md'))).toBe(true)
    writeFileSync(join(dir, 'agents', 'scout.md'), 'MY OWN SCOUT RULES')
    await chat.send(store.createSession('scout', null).id, 'hi')
    expect(calls.at(-1)!.systemPrompt).toContain('MY OWN SCOUT RULES')
  })
  it('runs at most three agents at once', async () => {
    const run = [1, 2, 3].map(() => store.createSession('scout', null))
    const busy = run.map((s) => chat.send(s.id, 'slow'))
    await expect(chat.send(store.createSession('scout', null).id, 'hi')).rejects.toThrow('TOO_MANY_RUNNING')
    run.forEach((s) => chat.stop(s.id)); await Promise.all(busy)
  })
})

describe('the master brain acts for the owner', () => {
  const setup = async (): Promise<{ id: string; sessionId: string; messageId: string }> => {
    const s = store.createSession('master', null)
    await chat.send(s.id, 'a'); await chat.send(s.id, 'b')
    const id = chat.approvePlan(s.id, store.getSession(s.id)!.messages.at(-1)!.id).id
    await chat.send(s.id, 'start now please')
    return { id, sessionId: s.id, messageId: store.getSession(s.id)!.messages.at(-1)!.id }
  }

  it('proposes actions and does nothing until Start', async () => {
    const { sessionId, messageId } = await setup()
    const m = store.getSession(sessionId)!.messages.at(-1)!
    expect(m.actions).toMatchObject({ open: 'brand', background: [{ agent: 'scout' }] })
    expect(m.text).not.toContain('simon-actions')
    expect(store.listSessions({ agentId: 'scout' })).toHaveLength(0)
    chat.dismissActions(sessionId, messageId)
    await expect(chat.runActions(sessionId, messageId)).rejects.toThrow('NO_PENDING_ACTION')
  })
  it('opens Brand first while Scout works on the side and leaves a report', async () => {
    const { id, sessionId, messageId } = await setup()
    await chat.runActions(sessionId, messageId)
    expect(events.find((e) => e.type === 'handover')).toMatchObject({ agentId: 'brand' })
    expect(store.readDoc(id, 'scout/mission.md')).toContain('Clinic Atlas')
    expect(store.getProject(id)).toMatchObject({ side: ['scout'] })
    expect(store.getProject(id)!.order![0]).toBe('brand')
    expect(chat.inbox().map((x) => x.kind)).toContain('report')
    const mission = store.listSessions({ agentId: 'scout' })[0]
    chat.markSeen(mission.id)
    expect(chat.inbox().map((x) => x.kind)).not.toContain('report')
    expect(() => store.stepAction(id, 'BR-01', 'confirm')).not.toThrow() // Scout's open steps do not block Brand
  })
})

describe('what agents may do without asking', () => {
  const root = join(tmpdir(), 'simon-root'), cwd = join(root, 'projects', 'p')
  const run = (tool: string, input: Record<string, unknown>, free = true): string => decide(tool, input, cwd, root, free)
  it('keeps reading inside Simon data', () => {
    expect(run('Read', { file_path: 'brief.md' })).toBe('allow')
    expect(run('Read', { file_path: join(tmpdir(), 'secret.txt') })).toBe('deny')
    expect(run('Read', { file_path: '../../../secret.txt' })).toBe('deny')
    expect(run('Glob', { pattern: join(tmpdir(), '*') })).toBe('deny')
    expect(run('Grep', { pattern: 'a.*b', path: cwd })).toBe('allow')
  })
  it('saves notes freely only inside the project', () => {
    expect(run('Write', { file_path: 'scout/report.md' })).toBe('allow')
    expect(run('Write', { file_path: 'project.json' })).toBe('ask')
    expect(run('Write', { file_path: '../other/x.md' })).toBe('deny')
    expect(run('WebSearch', { query: 'x' })).toBe('allow')
    expect(run('WebSearch', { query: 'x' }, false)).toBe('ask')
    expect(run('Bash', { command: 'dir' })).toBe('ask')
  })
})

describe('attachments and daily use', () => {
  it('copies an attached file into the project and counts tokens per day', async () => {
    const p = store.createProject('A')
    const src = join(store.root, 'logo.png'); writeFileSync(src, 'x')
    expect(store.attach(p.id, src)).toBe('files/logo.png')
    expect(store.attach(p.id, src)).toBe('files/logo-2.png')
    await chat.send(store.createSession('scout', p.id).id, 'hi')
    expect(Object.values(store.usage())[0]).toBe(1040)
  })
})
