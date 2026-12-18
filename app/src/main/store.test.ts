import { describe, it, expect, beforeEach } from 'vitest'
import { mkdtempSync, existsSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DataStore, slugify } from './store'

let store: DataStore
beforeEach(() => { store = new DataStore(mkdtempSync(join(tmpdir(), 'simon-store-'))) })

describe('DataStore', () => {
  it('seeds the Altio workspace bound to the Simon voice', () => {
    const w = store.workspace()
    expect(w.name).toBe('Altio'); expect(w.voiceId).toBe('simon'); expect(w.agents.length).toBe(9)
  })
  it('creates projects with unique ids and persists them', () => {
    const a = store.createProject('Clinic website'), b = store.createProject('Clinic website')
    expect(a.id).toBe('clinic-website'); expect(b.id).toBe('clinic-website-2')
    expect(new DataStore(store.root).listProjects().map((p) => p.name)).toEqual(['Clinic website', 'Clinic website'])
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
