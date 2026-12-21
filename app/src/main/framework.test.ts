import { describe, it, expect, beforeEach } from 'vitest'
import { mkdtempSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DataStore } from './store'
import { ChatService, type ChatEvent } from './chat'
import { MockEngine } from './engine'
import { buildSystemPrompt, splitHandoff, toolsFor } from './prompts'
import { extractActions } from './plan'
import { FrameworkPackSchema } from '../shared/frameworkSchema'
import { ALTIO_PACK, BLANK_PACK, GENERAL_PACK, PIPELINE_PACK, TEMPLATES } from '../shared/templates'
import { buildDashboard, renderDashboard } from '../shared/dashboard'

let store: DataStore
const dir = (): string => mkdtempSync(join(tmpdir(), 'simon-fw-'))
beforeEach(() => { store = new DataStore(dir()) }) // the default framework is Altio

describe('bundled frameworks', () => {
  it.each(TEMPLATES.map((t) => [t.id, t] as const))('%s is complete and consistent', (_id, pack) => {
    FrameworkPackSchema.parse(pack)
    const ids = pack.agents.map((a) => a.id), prefixes = pack.agents.map((a) => a.prefix)
    expect(new Set(ids).size).toBe(ids.length); expect(new Set(prefixes).size).toBe(prefixes.length)
    expect(pack.agents.filter((a) => a.kind === 'master')).toHaveLength(1)
    for (const a of pack.agents) if (a.parent) expect(pack.agents.find((x) => x.id === a.parent)?.kind).toBe('lead')
    for (const [id, list] of Object.entries(pack.config.reads ?? {})) { expect(ids).toContain(id); for (const r of list) expect(ids).toContain(r) }
    for (const t of pack.config.projectTypes ?? []) for (const id of t.agents) expect(ids).toContain(id)
    for (const [id, files] of Object.entries(pack.config.knowledge ?? {})) for (const f of files) { expect(ids).toContain(id); expect(Object.keys(pack.knowledge)).toContain(f) }
  })
  it('the Altio framework has 3 leads and 8 specialists, each with its own instructions', () => {
    expect(ALTIO_PACK.agents.filter((a) => a.kind === 'lead').map((a) => a.id)).toEqual(['desk', 'studio', 'growth'])
    const specialists = ALTIO_PACK.agents.filter((a) => a.kind === 'specialist')
    expect(specialists).toHaveLength(8)
    for (const a of ALTIO_PACK.agents) expect(ALTIO_PACK.instructions[a.id]?.length).toBeGreaterThan(60)
    for (const s of specialists) expect(s.parent).toBeTruthy()
  })
})

describe('workspaces from frameworks', () => {
  it('a new account starts with Altio, written as editable files', () => {
    expect(store.workspace().framework).toBe('altio'); expect(store.workspace().agents).toHaveLength(12)
    const fw = store.framework()
    expect(existsSync(join(fw.dir, 'agents', 'scout.md'))).toBe(true)
    expect(fw.instructions('scout')).toContain('You are Scout')
    expect(fw.playbooks('scout').map((p) => p.name)).toEqual(['find-prospects', 'first-message', 'qualify-lead'])
    expect(fw.knowledgeFor('scout', 1500)).toContain('Ideal client')
  })
  it('creates a workspace from any template, each with its own agents and files', () => {
    const id = store.createWorkspace('Study', 'general')
    expect(store.workspace().agents.map((a) => a.id)).toEqual(GENERAL_PACK.agents.map((a) => a.id))
    expect(store.framework().projectTypes.map((t) => t.id)).toEqual(['project', 'study'])
    store.createWorkspace('Empty', 'blank'); expect(store.workspace().agents).toHaveLength(BLANK_PACK.agents.length)
    store.switchWorkspace('altio'); expect(store.workspace().agents).toHaveLength(12)
    expect(store.listWorkspaces().map((w) => w.id)).toContain(id)
  })
  it('exports a framework and imports it as a new workspace', () => {
    store.saveFramework({ instruction: { agentId: 'scout', text: 'MY SCOUT' }, playbook: { agentId: 'scout', name: 'Extra one', text: 'EXTRA' } })
    const pack = store.exportFramework()
    expect(pack.instructions.scout).toBe('MY SCOUT'); expect(pack.playbooks.scout.some((p) => p.name === 'extra-one')).toBe(true)
    const id = store.createWorkspace('Copy', JSON.parse(JSON.stringify(pack)))
    expect(id).toBe('copy'); expect(store.framework().instructions('scout')).toBe('MY SCOUT')
    expect(store.workspace().agents.map((a) => a.id)).toEqual(ALTIO_PACK.agents.map((a) => a.id))
    expect(() => store.createWorkspace('Bad', { id: 'x' } as never)).toThrow()
  })
})

describe('agents', () => {
  it('edits name, icon, role and team, and refuses bad changes', () => {
    store.updateAgent('scout', { name: 'Hunter', icon: 'eye', role: 'Finds leads.' })
    expect(store.workspace().agents.find((a) => a.id === 'scout')).toMatchObject({ name: 'Hunter', icon: 'eye', role: 'Finds leads.', parent: 'desk' })
    store.updateAgent('scout', { parent: 'growth' }); expect(store.workspace().agents.find((a) => a.id === 'scout')!.parent).toBe('growth')
    expect(() => store.updateAgent('scout', { parent: 'dev' })).toThrow('BAD_PARENT')
    expect(() => store.updateAgent('scout', { name: ' ' })).toThrow('NAME_REQUIRED')
    expect(store.updateAgent('master', { kind: 'specialist' }).agents.find((a) => a.id === 'master')!.kind).toBe('master')
  })
  it('adds a specialist under a lead with its own instruction file, and removes it again', () => {
    store.addAgent('Legal', 'scales', 'Reads contracts.', { parent: 'desk' })
    const legal = store.workspace().agents.find((a) => a.id === 'legal')!
    expect(legal).toMatchObject({ kind: 'specialist', parent: 'desk' }); expect(store.framework().instructions('legal')).toBe('Reads contracts.')
    store.removeAgent('legal'); expect(store.workspace().agents.some((a) => a.id === 'legal')).toBe(false)
    expect(existsSync(join(store.framework().dir, 'agents', 'legal.md'))).toBe(false)
  })
  it('will not remove the master brain or an agent with steps in a project', () => {
    expect(() => store.removeAgent('master')).toThrow('CANNOT_REMOVE')
    const p = store.applyPlan(store.createProject('A').id, { projectName: 'A', summary: '', checklists: { scout: [{ title: 'x', required: true }] } })
    expect(p.checklists.scout).toBeDefined(); expect(() => store.removeAgent('scout')).toThrow('AGENT_IN_USE')
  })
  it('a lead that is removed frees its team', () => {
    store.removeAgent('growth'); expect(store.workspace().agents.find((a) => a.id === 'content')!.parent).toBeUndefined()
  })
})

describe('project folder and index', () => {
  const plan = (): string => store.applyPlan(store.createProject('Bora Health').id, { projectName: 'Bora Health', type: 'landing-page', summary: 's', brief: 'Clinic landing page', details: 'long', checklists: { branding: [{ title: 'Mini brand', required: true }], dev: [{ title: 'Build', required: true }] } }).id
  it('writes INDEX.md and decisions.md and keeps the index current', () => {
    const id = plan()
    expect(store.readDoc(id, 'INDEX.md')).toContain('| Short brief: read first | App | `brief.md` |'); expect(store.readDoc(id, 'decisions.md')).toContain('# Decisions')
    store.writeAgentHandoff(id, 'branding', 'Palette chosen.', 'Full report', 'colour | blue and white | clinic feel | owner')
    const index = store.readDoc(id, 'INDEX.md')
    expect(index).toContain('| Short summary: read this first | Branding | `branding/summary.md` |'); expect(index).toContain('`branding/report.md`')
    expect(store.readDoc(id, 'decisions.md')).toContain('[Branding,'); expect(store.readDoc(id, 'decisions.md')).toContain('blue and white')
    expect(store.readDoc(id, 'branding/summary.md')).toMatch(/^---\nagent: branding\nproject: Bora Health\nupdated: \d{4}-\d{2}-\d{2}\n---/)
  })
  it('records the owner\'s skips as decisions', () => {
    const id = plan(); store.stepAction(id, 'BR-01', 'skip', 'client has a brand already')
    expect(store.readDoc(id, 'decisions.md')).toContain('[Owner,'); expect(store.readDoc(id, 'decisions.md')).toContain('client has a brand already')
  })
  it('splits a handoff into summary, decisions and report', () => {
    expect(splitHandoff('## Summary\nS\n## Decisions\na | b\n## Report\nR')).toEqual({ summary: 'S', decisions: 'a | b', report: 'R' })
    expect(splitHandoff('just text')).toEqual({ summary: 'just text', decisions: '', report: '' })
  })
  it('turns a signed lead into a delivery project that starts from the same brief', () => {
    const lead = store.applyPlan(store.createProject('Cabinet X').id, { projectName: 'Cabinet X', type: 'lead', summary: '', brief: 'Needs a landing page', checklists: { scout: [{ title: 'Qualify', required: true }] } })
    store.writeAgentHandoff(lead.id, 'closure', 'Devis signed for 1,000 MAD', '', '')
    const next = store.startDelivery(lead.id)
    expect(next.name).toBe('Cabinet X delivery'); expect(store.readDoc(next.id, 'brief.md')).toContain('Needs a landing page')
    expect(store.readDoc(next.id, 'brief-full.md')).toContain('Devis signed for 1,000 MAD'); expect(next.hasPlan).toBe(false)
  })
})

describe('what an agent is given', () => {
  it('gets its instructions, knowledge and playbook list, but only the summaries it reads', async () => {
    const events: ChatEvent[] = [], seen: { systemPrompt: string }[] = []
    const mock = new MockEngine()
    const chat = new ChatService(store, { run: (a) => { seen.push(a); return mock.run(a) } }, (e) => events.push(e))
    const id = store.applyPlan(store.createProject('P').id, { projectName: 'P', summary: '', brief: 'Brief text', checklists: { scout: [{ title: 'a', required: true }], closure: [{ title: 'b', required: true }], expand: [{ title: 'c', required: true }] } }).id
    store.writeAgentHandoff(id, 'scout', 'SCOUT-SUMMARY', '', ''); store.writeAgentHandoff(id, 'expand', 'EXPAND-SUMMARY', '', '')
    await chat.send(store.createSession('closure', id).id, 'hello')
    const prompt = seen.at(-1)!.systemPrompt
    expect(prompt).toContain('You are Closure'); expect(prompt).toContain('Altio offer'); expect(prompt).toContain('SCOUT-SUMMARY')
    expect(prompt).not.toContain('EXPAND-SUMMARY'); expect(prompt).toContain('PLAYBOOKS'); expect(prompt).toContain('devis'); expect(prompt).toContain('PROJECT MAP')
  })
  it('a lead sees its team and may only send its own team', async () => {
    const w = store.workspace(), desk = w.agents.find((a) => a.id === 'desk')!
    const text = buildSystemPrompt({ workspace: w, agent: desk, project: null, projects: [], rules: 'r', role: 'role' })
    expect(text).toContain('YOUR TEAM'); expect(text).toContain('scout (Scout)'); expect(text).not.toContain('dev (Dev)'); expect(text).toContain('simon-actions')
    const block = '```simon-actions\n{"open": "scout", "background": [{"agent": "dev", "task": "x"}, {"agent": "closure", "task": "y"}]}\n```'
    const got = extractActions(block, w.agents.filter((a) => a.parent === 'desk').map((a) => a.id))
    expect(got.actions).toMatchObject({ open: 'scout', background: [{ agent: 'closure' }] })
  })
  it('the master brain lists leads and teams, and knows the plan format', () => {
    const w = store.workspace(), master = w.agents.find((a) => a.id === 'master')!
    const text = buildSystemPrompt({ workspace: w, agent: master, project: null, projects: [], rules: 'r', role: 'role', projectTypes: store.framework().projectTypes, interview: ['q1'] })
    expect(text).toContain('desk (Desk) [lead]'); expect(text).toContain('scout (Scout) [under desk]'); expect(text).toContain('"dashboard"')
  })
  it('tools follow the framework settings', () => {
    const scout = store.workspace().agents.find((a) => a.id === 'scout')!
    expect(toolsFor(scout, ['WebSearch'])).toEqual(['Read', 'Glob', 'Grep', 'WebSearch'])
    expect(toolsFor(store.workspace().agents[0])).toEqual(['Read', 'Glob', 'Grep'])
  })
})

describe('dashboard', () => {
  it('counts from the project files and writes one self-contained page', () => {
    const p = store.applyPlan(store.createProject('Bora').id, { projectName: 'Bora', type: 'landing-page', summary: '', checklists: { branding: [{ title: 'a', required: true }, { title: 'b', required: true }] } })
    store.stepAction(p.id, 'BR-01', 'confirm')
    const data = store.dashboard()
    expect(data.totals).toMatchObject({ projects: 1, stepsDone: 1, stepsOpen: 1 }); expect(data.projects[0]).toMatchObject({ pct: 50, state: 'active', type: 'landing-page' })
    expect(data.weekly.at(-1)!.done).toBe(1)
    const { html, path } = store.writeDashboard()
    expect(existsSync(path)).toBe(true); expect(readFileSync(path, 'utf8')).toBe(html)
    expect(html).toContain('Bora'); expect(html).not.toMatch(/<script|https?:\/\//)
  })
  it('flags stalled work, a crowded workspace and a plan limit', () => {
    const w = store.workspace()
    const mkp = (n: number) => ({ id: `p${n}`, name: `P${n}`, createdAt: '2026-01-01T00:00:00Z', hasPlan: true, checklists: { scout: [{ id: 'SC-01', title: 't', required: true, state: 'todo' as const }] } })
    const d = buildDashboard({ workspace: { ...w, projectLimit: 1 }, projects: [mkp(1), mkp(2)].map((p) => ({ p, events: [] })), sessions: [], usage: {}, limits: { five_hour: { utilization: 91 } }, now: new Date('2026-03-01') })
    expect(d.notes.join(' ')).toMatch(/above your healthy limit of 1/); expect(d.notes.join(' ')).toMatch(/Stalled/); expect(d.notes.join(' ')).toMatch(/91%/)
    expect(renderDashboard(d)).toContain('P1')
  })
})
