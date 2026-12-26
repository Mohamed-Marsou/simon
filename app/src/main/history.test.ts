import { describe, expect, it, beforeEach } from 'vitest'
import { TEAM_PACK } from './testing/teamPack'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DataStore } from './store'
import { ChatService } from './chat'
import { MockEngine } from './engine'
import { importHistory, stats } from './history'

const file = {
  kind: 'simon-history', workspace: 'altio', lockedOn: '2026-12-25',
  projects: [{ id: 'cafe', name: 'Cafe', createdAt: '2026-11-01T10:00:00.000Z', brief: 'A cafe site.', decisions: ['No online payment'], checklists: { dev: [{ title: 'Front end', done: true }, { title: 'Back end', done: false }], nobody: [{ title: 'Extra', done: false }] } }],
  sessions: [
    { ref: 'a1', projectId: 'cafe', agentId: 'dev', title: 'Build it', start: '2026-11-02T10:00:00.000Z', end: '2026-11-02T12:00:00.000Z', you: 1800, ai: 3600, messages: 5, tools: 20, tokens: 1000, cost: 2.5, first: 'Build the site', last: 'Done.' },
    { ref: 'a2', projectId: 'gone', agentId: 'nobody', title: 'Talk', start: '2026-12-03T10:00:00.000Z', end: '2026-12-03T10:05:00.000Z', ai: 60 }
  ]
}

describe('importing work history', () => {
  let store: DataStore
  beforeEach(() => { store = new DataStore(mkdtempSync(join(tmpdir(), 'simon-hist-')), undefined, undefined, TEAM_PACK) })

  it('creates projects with their progress and chats with their own dates', () => {
    expect(importHistory(store, file)).toEqual({ projects: 1, sessions: 2 })
    const p = store.getProject('cafe')!
    expect(p.checklists.dev.map((s) => s.state)).toEqual(['done', 'todo'])
    expect(store.readDoc('cafe', 'progress.md')).toContain('Progress locked on 2026-12-25')
    expect(store.readDoc('cafe', 'decisions.md')).toContain('No online payment')
    const chats = store.listSessions({ projectId: 'cafe' })
    expect(chats).toHaveLength(1)
    expect(store.getSession(chats[0].id)!.updatedAt).toBe('2026-11-02T12:00:00.000Z')
    const s = stats(store)
    expect(s.total).toMatchObject({ sessions: 2, you: 1800, ai: 3660, cost: 2.5 })
    expect(s.byProject).toEqual([expect.objectContaining({ id: 'cafe', you: 1800, ai: 3600 })])
    expect(s.byMonth.map((m) => m.month)).toEqual(['2026-11', '2026-12'])
    expect(s.activeDays).toBe(2)
  })
  it('can run twice without doubling, and keeps progress made since', () => {
    importHistory(store, file)
    expect(importHistory(store, file)).toEqual({ projects: 0, sessions: 0 })
    expect(stats(store).total.sessions).toBe(2)
  })
  it('refuses another workspace and other files', () => {
    expect(() => importHistory(store, { ...file, workspace: 'x' })).toThrow('OTHER_WORKSPACE')
    expect(() => importHistory(store, { hello: 1 })).toThrow()
  })
  it('counts new replies too', async () => {
    const chat = new ChatService(store, new MockEngine(), () => undefined)
    const s = store.createSession('master', null)
    await chat.send(s.id, 'hello'); await chat.send(s.id, 'again')
    const t = stats(store).total
    expect(t.sessions).toBe(2); expect(t.messages).toBe(2); expect(t.ai).toBeGreaterThan(0); expect(t.tokens).toBeGreaterThan(0)
  })
  it('goes away with its workspace', () => {
    store.createWorkspace('Lab', 'general'); importHistory(store, { ...file, workspace: 'lab' })
    store.deleteWorkspace()
    expect(store.db.prepare('select count(*) as n from history').get()).toEqual({ n: 0 })
  })
})
