import { describe, it, expect, beforeEach } from 'vitest'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DataStore } from './store'
import { ChatService, type ChatEvent } from './chat'
import { MockEngine } from './engine'
import { buildSystemPrompt } from './prompts'

let store: DataStore, events: ChatEvent[], chat: ChatService
beforeEach(() => { store = new DataStore(mkdtempSync(join(tmpdir(), 'simon-chat-'))); events = []; chat = new ChatService(store, new MockEngine(), (e) => events.push(e)) })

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
    const st = new DataStore(mkdtempSync(join(tmpdir(), 'simon-p-')))
    const w = st.workspace(); const p = st.createProject('Clinic')
    const planned = st.applyPlan(p.id, { projectName: 'Clinic', summary: 's', checklists: { skeptic: [{ title: 'Risks ranked', required: true }] } })
    const text = buildSystemPrompt({ workspace: w, agent: w.agents.find((a) => a.id === 'skeptic')!, project: planned, plan: st.readPlan(p.id), projects: [planned] })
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
    const st = new DataStore(mkdtempSync(join(tmpdir(), 'simon-h-')))
    const p = st.applyPlan(st.createProject('C').id, { projectName: 'C', summary: '', checklists: { scout: [{ title: 'A', required: true }] } })
    st.stepAction(p.id, 'SC-01', 'confirm')
    const w = st.workspace()
    const text = buildSystemPrompt({ workspace: w, agent: w.agents.find((a) => a.id === 'skeptic')!, project: p, plan: '', projects: [p], handoffs: st.readHandoffs(p.id), note: 'continue at SK-02' })
    expect(text).toContain('NOTES FROM EARLIER AGENTS'); expect(text).toContain('SC-01 A (confirmed)'); expect(text).toContain('continue at SK-02')
  })
  it('adds custom agents with unique ids and prefixes', () => {
    const w = store.addAgent('Scout', 'eye'); const a = w.agents.at(-1)!
    expect(a.id).toBe('scout-2'); expect(a.prefix).not.toBe('SC')
  })
})
