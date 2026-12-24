import { describe, it, expect } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { openDb } from './db'
import { randomKey, sealValue } from './crypto'
import { BACKUP_DIR, migrateAccount } from './migrate'
import { DataStore } from './store'
import { ChatService } from './chat'
import { MockEngine } from './engine'

// Made by running the app's code as it was before the database (see test/fixtures): a plan, hand-overs,
// chats, a side mission, notes, a dashboard, a file an agent created and a second workspace.
const fixture = JSON.parse(readFileSync(join(__dirname, '../../test/fixtures/old-data.json'), 'utf8')) as { state: Record<string, any>; files: Record<string, string> }

function oldAccount(extra: Record<string, unknown> = {}): { dir: string; key: Buffer } {
  const dir = mkdtempSync(join(tmpdir(), 'simon-mig-')), key = randomKey()
  const db = openDb(join(dir, 'simon.db'))
  db.exec('create table kv (k text primary key, v blob not null)')
  const put = db.prepare('insert into kv values (?, ?)')
  for (const [k, v] of Object.entries({ ...fixture.state, ...extra })) put.run(k, sealValue(key, JSON.stringify(v)))
  db.close()
  for (const [path, text] of Object.entries(fixture.files)) {
    mkdirSync(dirname(join(dir, 'files', path)), { recursive: true })
    writeFileSync(join(dir, 'files', path), text)
  }
  return { dir, key }
}

const project = 'workspaces/altio/projects/clinic-website'

describe('moving old data into the database', () => {
  it('copies everything over, keeps a backup and leaves only real files on disk', async () => {
    const { dir, key } = oldAccount()
    expect(migrateAccount(dir, key)).toBe(true)
    const store = new DataStore(join(dir, 'files'), openDb(join(dir, 'data.db'), key))

    expect(store.listWorkspaces().map((w) => w.id)).toEqual(['altio', 'personal'])
    expect(store.settings().introDone).toBe(true)
    expect(store.workspaceId).toBe(fixture.state['settings'].workspaceId)
    store.switchWorkspace('altio')
    expect(store.listProjects().map((p) => p.id)).toEqual(['clinic-website'])
    expect(store.readDoc('clinic-website', 'brief.md')).toBe(fixture.files[`${project}/brief.md`])
    expect(store.readDoc('clinic-website', 'scout/report.md')).toBe(fixture.files[`${project}/scout/report.md`])
    expect(store.readNotes('clinic-website')).toBe('Owner note: budget is small.')
    expect(store.readWords()).toBe('Simon, Altio')
    expect(store.framework().instructions('scout')).toBe(fixture.files['workspaces/altio/framework/agents/scout.md'].trim())
    expect(store.usage()).toEqual(fixture.state['ws:altio:usage'])
    const sessions = Object.keys(fixture.state).filter((k) => k.startsWith('ws:altio:session:'))
    expect(store.listSessions()).toHaveLength(sessions.length)
    for (const k of sessions) expect(store.getSession(fixture.state[k].id)!.messages.map((m) => m.text)).toEqual(fixture.state[k].messages.map((m: { text: string }) => m.text))

    // the file the agent was asked to make stays a file; documents are no longer lying around
    expect(readFileSync(join(dir, 'files', project, 'x/README.md'), 'utf8')).toBe('# X\n')
    expect(existsSync(join(dir, 'files', project, 'brief.md'))).toBe(false)
    expect(existsSync(join(dir, 'files', 'workspaces/altio/framework'))).toBe(false)
    expect(existsSync(join(dir, 'simon.db'))).toBe(false)
    expect(readFileSync(join(dir, BACKUP_DIR, 'files', project, 'brief.md'), 'utf8')).toBe(fixture.files[`${project}/brief.md`])
    expect(existsSync(join(dir, BACKUP_DIR, 'simon.db'))).toBe(true)

    // the new database is encrypted as a whole
    store.db.pragma('wal_checkpoint(TRUNCATE)')
    const bytes = readFileSync(join(dir, 'data.db'))
    expect(bytes.subarray(0, 15).toString()).not.toBe('SQLite format 3')
    for (const word of ['Clinic', 'Scout', 'create table']) expect(bytes.includes(word)).toBe(false)
    expect(() => openDb(join(dir, 'data.db'), randomKey())).toThrow()
    expect(() => openDb(join(dir, 'data.db'))).toThrow()

    // undo of the created file still works after the move
    const chat = new ChatService(store, new MockEngine(), () => {})
    const withFile = store.listSessions().map((s) => store.getSession(s.id)!).find((s) => s.messages.some((m) => m.filesState === 'done'))!
    expect(chat.undo(withFile.id, withFile.messages.find((m) => m.filesState === 'done')!.id, 'undo').done).toContain('x/README.md')
    expect(existsSync(join(dir, 'files', project, 'x'))).toBe(false)

    expect(migrateAccount(dir, key)).toBe(false)
    store.db.close()
  }, 30000)

  it('leaves the old data exactly as it was when anything fails', () => {
    const { dir, key } = oldAccount({ 'ws:altio:project:broken': { nonsense: true } })
    expect(() => migrateAccount(dir, key)).toThrow()
    expect(existsSync(join(dir, 'data.db'))).toBe(false)
    expect(readdirSync(dir).filter((f) => f.startsWith('data.db'))).toEqual([])
    expect(existsSync(join(dir, 'simon.db'))).toBe(true)
    for (const [path, text] of Object.entries(fixture.files)) expect(readFileSync(join(dir, 'files', path), 'utf8')).toBe(text)
  })

  it('does nothing for a new account', () => {
    expect(migrateAccount(mkdtempSync(join(tmpdir(), 'simon-new-')), randomKey())).toBe(false)
  })
})
