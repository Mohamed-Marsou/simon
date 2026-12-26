import { describe, it, expect, beforeEach } from 'vitest'
import { TEAM_PACK } from './testing/teamPack'
import { existsSync, mkdtempSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DataStore } from './store'
import { moveProject, movePreview } from './move'
import { ChatService } from './chat'
import { MockEngine, type Engine } from './engine'

let store: DataStore, id: string, other: string
const plan = { projectName: 'Cafe site', summary: 'A cafe site.', brief: 'Brief.', checklists: { scout: [{ title: 'Find leads', required: true }], closure: [{ title: 'Send devis', required: true }] } }
beforeEach(() => {
  store = new DataStore(mkdtempSync(join(tmpdir(), 'simon-move-')), undefined, undefined, TEAM_PACK)
  other = store.createWorkspace('Personal', 'general')
  store.switchWorkspace('altio')
  id = store.createProject('Cafe site').id
  store.applyPlan(id, plan)
})

describe('moving a project between workspaces', () => {
  it('takes steps, chats, history and files there, and back again', async () => {
    const chat = new ChatService(store, new MockEngine(), () => {})
    const s = store.createSession('scout', id)
    await chat.send(s.id, 'Look for cafes')
    store.stepAction(id, 'SC-01', 'skip', 'known already')
    store.saveNotes(id, 'my note')
    const before = store.events(id)

    const moved = moveProject(store, id, other)
    expect(store.getProject(id)).toBeNull(); expect(store.getSession(s.id)).toBeNull()
    store.switchWorkspace(other)
    const agents = store.workspace().agents
    expect(agents.some((a) => a.id === 'scout')).toBe(true)
    expect(moved.checklists['scout'][0]).toMatchObject({ state: 'skipped', title: 'Find leads' })
    expect(store.readNotes(moved.id)).toBe('my note')
    const session = store.getSession(s.id)!
    expect(session).toMatchObject({ workspaceId: other, projectId: moved.id, agentId: 'scout' })
    expect(session.sdkSessionId).toBeUndefined()
    expect(session.handoffNote).toContain('Look for cafes')
    expect(store.events(moved.id).slice(0, before.length).map((e) => e.ts)).toEqual(before.map((e) => e.ts))
    expect(store.readDoc(moved.id, 'INDEX.md')).toContain('scout/summary.md')

    const back = moveProject(store, moved.id, 'altio')
    store.switchWorkspace('altio')
    expect(back.checklists['scout'][0].id).toBe('SC-01')
    expect(store.getSession(s.id)!.agentId).toBe('scout')
  })

  it('can hand two agents to one and keeps every step and file', () => {
    const target = movePreview(store, id, other).targets[0].id
    for (const a of ['scout', 'closure']) { store.putDoc(id, `${a}/report.md`, `from ${a}`); mkdirSync(join(store.projectDir(id), a), { recursive: true }); writeFileSync(join(store.projectDir(id), a, 'list.txt'), `file of ${a}`) }
    const moved = moveProject(store, id, other, { scout: target, closure: target })
    store.switchWorkspace(other)
    expect(moved.checklists[target].map((s) => s.title)).toEqual(['Find leads', 'Send devis'])
    expect(new Set(moved.checklists[target].map((s) => s.id)).size).toBe(2)
    const report = store.readDoc(moved.id, `${target}/report.md`)
    expect(readFileSync(join(store.projectDir(moved.id), target, 'list.txt'), 'utf8')).toMatch(/file of (scout|closure)[\s\S]*file of (scout|closure)/)
    expect(report).toContain('from scout'); expect(report).toContain('from closure')
    expect(existsSync(join(store.projectDir(moved.id), '_moving-scout'))).toBe(false)
  })

  it('refuses while an agent is working, and ends a reply at once even if the engine hangs', async () => {
    const hangs: Engine = { run: (a) => { a.onEvent({ type: 'text', text: 'partial ' }); return new Promise(() => {}) } }
    const chat = new ChatService(store, hangs, () => {})
    const s = store.createSession('scout', id)
    const p = chat.send(s.id, 'go')
    expect(() => chat.move(id, other, {})).toThrow('PROJECT_BUSY')
    chat.stop(s.id); await p
    expect(chat.isRunning(s.id)).toBe(false)
    expect(store.getSession(s.id)!.messages.at(-1)!.text).toMatch(/^partial +\[stopped\]$/)
  })
})
