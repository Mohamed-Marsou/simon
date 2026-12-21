import { describe, it, expect, beforeEach } from 'vitest'
import { mkdtempSync, existsSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DataStore, slugify } from './store'

import { PIPELINE_PACK } from '../shared/templates'
const mk = (dir: string): DataStore => new DataStore(dir, undefined, undefined, PIPELINE_PACK)
let store: DataStore
beforeEach(() => { store = mk(mkdtempSync(join(tmpdir(), 'simon-store-'))) })

describe('DataStore', () => {
  it('seeds the Altio workspace bound to the Simon voice', () => {
    const w = store.workspace()
    expect(w.name).toBe('Altio'); expect(w.voiceId).toBe('simon'); expect(w.agents.length).toBe(9)
  })
  it('creates projects with unique ids and persists them', () => {
    const a = store.createProject('Clinic website'), b = store.createProject('Clinic website')
    expect(a.id).toBe('clinic-website'); expect(b.id).toBe('clinic-website-2')
    expect(mk(store.root).listProjects().map((p) => p.name)).toEqual(['Clinic website', 'Clinic website'])
  })
  it('slugifies awkward names', () => expect(slugify('  Café « Halfway »! ')).toBe('cafe-halfway'))
  it('applies a plan: writes plan.md and numbered steps', () => {
    const p = store.createProject('Draft')
    const next = store.applyPlan(p.id, { projectName: 'Clinic website', summary: 'A booking site.', checklists: { skeptic: [{ title: 'Risks ranked', required: true }, { title: 'Verdict', required: false }] } })
    expect(next.hasPlan).toBe(true); expect(next.checklists.skeptic.map((s) => s.id)).toEqual(['SK-01', 'SK-02'])
    expect(existsSync(join(store.projectDir(p.id), 'plan.md'))).toBe(true)
    expect(readFileSync(join(store.projectDir(p.id), 'plan.md'), 'utf8')).toContain('- [ ] SK-02 Verdict (optional)')
  })
  it('stores sessions and messages, newest first', async () => {
    const s1 = store.createSession('scout', null, 'one'); await new Promise((r) => setTimeout(r, 5))
    const s2 = store.createSession('scout', null, 'two')
    store.addMessage(s1.id, { role: 'user', text: 'hi' })
    expect(store.listSessions({ agentId: 'scout' })[0].id).toBe(s1.id) // touched last
    expect(store.getSession(s1.id)!.messages[0].text).toBe('hi')
    expect(store.listSessions({ agentId: 'brand' })).toEqual([]); expect(s2.id).not.toBe(s1.id)
  })
})

describe('steps', () => {
  const plan = { projectName: 'C', summary: '', checklists: { scout: [{ title: 'A', required: true }, { title: 'B', required: false }], skeptic: [{ title: 'C', required: true }] } }
  const setup = (): string => store.applyPlan(store.createProject('C').id, plan).id
  it('blocks later steps until required ones are resolved', () => {
    const id = setup()
    expect(() => store.stepAction(id, 'SK-01', 'confirm')).toThrow('STEP_BLOCKED')
    store.stepAction(id, 'SC-01', 'confirm')
    expect(store.stepAction(id, 'SK-01', 'confirm').checklists.skeptic[0].state).toBe('done') // optional SC-02 does not block
  })
  it('needs a reason to skip or revise, and can reopen', () => {
    const id = setup()
    expect(() => store.stepAction(id, 'SC-01', 'skip', '  ')).toThrow('REASON_REQUIRED')
    expect(store.stepAction(id, 'SC-01', 'skip', 'not needed').checklists.scout[0].skipReason).toBe('not needed')
    expect(() => store.stepAction(id, 'SC-01', 'confirm')).toThrow('STEP_ALREADY_CLOSED')
    expect(store.stepAction(id, 'SC-01', 'reopen').checklists.scout[0].state).toBe('todo')
  })
  it('writes a handoff note and history when an agent finishes', () => {
    const id = setup(); store.stepAction(id, 'SC-01', 'confirm')
    expect(store.readSummaries(id)).toContain('Summary from Scout')
    expect(store.events(id).map((e) => e.type)).toEqual(['plan', 'confirm', 'handoff'])
  })
  it('adds steps with the next id', () => {
    const id = setup()
    expect(store.addStep(id, 'scout', 'Extra', true).checklists.scout.at(-1)!.id).toBe('SC-03')
    expect(() => store.addStep(id, 'master', 'x', true)).toThrow('BAD_STEP')
  })
})

describe('workspaces and settings', () => {
  it('saves settings with defaults', () => {
    expect(store.settings().theme).toBe('dark'); store.saveSettings({ theme: 'light' }); expect(store.settings().theme).toBe('light')
  })
  it('creates, separates and switches workspaces', () => {
    store.createProject('Altio thing')
    const id = store.createWorkspace('Personal')
    expect(store.workspaceId).toBe(id); expect(store.listProjects()).toEqual([])
    expect(mk(store.root).workspaceId).toBe(id) // remembered
    store.switchWorkspace('altio'); expect(store.listProjects()).toHaveLength(1)
    expect(() => store.switchWorkspace('nope')).toThrow('WORKSPACE_NOT_FOUND')
  })
})
