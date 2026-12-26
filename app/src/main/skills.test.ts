import { describe, expect, it, beforeEach } from 'vitest'
import { TEAM_PACK } from './testing/teamPack'
import { mkdtempSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { formatSkill, parseSkill, slashCommand, skillSummary } from '../shared/skills'
import { SHIPPED_SKILLS } from '../shared/templates/shippedSkills'
import { openDb, createSchema } from './db'
import { DataStore } from './store'
import { ChatService, type ChatEvent } from './chat'
import { MockEngine, type Engine, type RunArgs } from './engine'

describe('the skill format', () => {
  it('reads a Claude SKILL.md, folded and quoted values included, and ignores other fields', () => {
    const s = parseSkill('---\r\nname: design\r\ndescription: >\r\n  Showing how something\r\n  will look.\r\nlicense: MIT\r\nmetadata:\r\n  v: 1\r\n---\r\n# Design\r\nStep one.\r\n')
    expect(s).toEqual({ name: 'design', use: 'Showing how something will look.', notFor: '', steps: '# Design\nStep one.' })
    expect(parseSkill('---\nname: "a"\ndescription: "Use: always"\n---\nx').use).toBe('Use: always')
  })
  it('round-trips through the form and keeps plain text usable', () => {
    const s = { name: 'Find clients', use: 'Looking for\nleads', notFor: 'closing', steps: '1. Search' }
    expect(parseSkill(formatSkill(s))).toEqual({ name: 'find-clients', use: 'Looking for leads', notFor: 'closing', steps: '1. Search' })
    expect(skillSummary(parseSkill(formatSkill(s)))).toBe('Looking for leads Not for: closing')
    expect(parseSkill('# Old one\n\nDo this first.', 'old-one')).toMatchObject({ name: 'old-one', use: 'Do this first.' })
  })
  it('knows a slash command from ordinary text', () => {
    expect(slashCommand('/design make a mockup')).toEqual({ slug: 'design', rest: 'make a mockup' })
    expect(slashCommand('/design')).toEqual({ slug: 'design', rest: '' })
    expect(slashCommand('see /design')).toBeNull(); expect(slashCommand('/usr/bin')).toBeNull()
  })
})

describe('skills in a chat', () => {
  let store: DataStore, chat: ChatService, seen: RunArgs[], events: ChatEvent[]
  beforeEach(() => {
    store = new DataStore(mkdtempSync(join(tmpdir(), 'simon-skill-')), undefined, undefined, TEAM_PACK)
    seen = []; events = []
    const mock = new MockEngine()
    const engine: Engine = { run: (a) => { seen.push(a); return mock.run(a) } }
    chat = new ChatService(store, engine, (e) => events.push(e))
    store.saveFramework({ playbook: { agentId: 'scout', name: 'design', text: formatSkill({ name: 'design', use: 'Mockups', notFor: 'code', steps: 'SECRET-STEPS' }) } })
  })
  const last = (id: string) => store.getSession(id)!.messages.at(-1)!

  it('Altio starts with no skills', () => {
    const fresh = new DataStore(mkdtempSync(join(tmpdir(), 'simon-skill-')), undefined, undefined, TEAM_PACK)
    for (const a of fresh.workspace().agents) expect(fresh.framework().playbooks(a.id)).toEqual([])
  })
  it('lists only the name and use line, then shows the skill the agent opens', async () => {
    const s = store.createSession('scout', null)
    await chat.send(s.id, 'please use a skill')
    expect(seen[0].systemPrompt).toContain('- design: Mockups Not for: code')
    expect(seen[0].systemPrompt).not.toContain('SECRET-STEPS')
    expect(events.some((e) => e.type === 'skill' && e.name === 'design')).toBe(true)
    expect(last(s.id).skills).toEqual(['design'])
  })
  it('/design gives the agent the steps and stays until removed', async () => {
    const s = store.createSession('scout', null)
    await chat.send(s.id, '/design which skill is chosen')
    expect(seen[0].prompt).toBe('which skill is chosen'); expect(seen[0].systemPrompt).toContain('SECRET-STEPS')
    await chat.send(s.id, 'which skill is chosen')
    expect(last(s.id).text).toBe('Chosen: design'); expect(store.getSession(s.id)!.skill).toBe('design')
    chat.setSkill(s.id, null)
    await chat.send(s.id, 'which skill is chosen')
    expect(last(s.id).text).toBe('Chosen: none')
    expect(() => chat.setSkill(s.id, 'nope')).toThrow('NO_SKILL')
  })
  it('/design on its own only sets the skill, without asking the agent', async () => {
    const s = store.createSession('scout', null)
    await chat.send(s.id, '/design')
    expect(seen).toHaveLength(0); expect(store.getSession(s.id)!.skill).toBe('design')
  })
  it('keeps one agent out of another agent\'s skills', async () => {
    const s = store.createSession('ads', null)
    await chat.send(s.id, 'hello')
    expect(() => seen[0].docs!.read('playbooks/scout/design.md')).toThrow('another agent')
  })
  it('removes the untouched shipped skills once and keeps edited ones', () => {
    const root = mkdtempSync(join(tmpdir(), 'simon-skill-'))
    const db = openDb(join(root, 'simon.db')); createSchema(db)
    new DataStore(root, db, undefined, TEAM_PACK)
    const [first, second] = SHIPPED_SKILLS.scout
    const put = db.prepare("insert into agent_files values ('altio', ?, ?)")
    put.run(`playbooks/scout/${first.name}.md`, `${first.text}\n`)
    put.run(`playbooks/scout/${second.name}.md`, 'MY OWN VERSION\n')
    db.prepare("delete from settings where key = 'shippedSkillsCleared'").run()
    const again = new DataStore(root, db, undefined, TEAM_PACK)
    expect(again.framework().playbooks('scout').map((p) => p.name)).toEqual([second.name])
  })
})

describe('deleting a workspace', () => {
  it('removes everything it holds, returns to Altio, and never deletes Altio', () => {
    const store = new DataStore(mkdtempSync(join(tmpdir(), 'simon-skill-')), undefined, undefined, TEAM_PACK)
    expect(() => store.deleteWorkspace()).toThrow('CANNOT_DELETE')
    store.createWorkspace('Personal', 'general')
    const p = store.createProject('Thing'); store.createSession('master', p.id); store.putDoc(p.id, 'brief.md', 'x')
    expect(store.workspaceContents()).toEqual({ projects: 1, chats: 1 })
    const folder = store.deleteWorkspace()
    expect(existsSync(folder)).toBe(true) // the caller puts it in the Recycle Bin
    expect(store.workspaceId).toBe('altio')
    expect(store.listWorkspaces().map((w) => w.id)).toEqual(['altio'])
    for (const t of ['projects', 'sessions', 'documents', 'agents', 'agent_files']) expect(store.db.prepare(`select count(*) as n from ${t} where ws_id = 'personal'`).get()).toEqual({ n: 0 })
  })
})
