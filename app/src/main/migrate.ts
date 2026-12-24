// Moves one account's data from before the database (sealed values in simon.db, documents and framework texts
// as files) into data.db. Order: back up, build a new database beside the old one, check every record, then
// switch. If anything fails the old data is untouched.
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmdirSync, rmSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { ProjectSchema, SessionSchema, SettingsSchema, WorkspaceSchema, type Project, type Session } from '../shared/schema'
import { createSchema, openDb, type Db } from './db'
import { openValue } from './crypto'
import { agentFiles } from './framework'
import { isAppDocument } from './docs'
import { readEvents, readProject, readSession, readWorkspace, writeEvent, writeProject, writeSession, writeWorkspace } from './records'
import type { Change } from './undo'

export const BACKUP_DIR = 'backup-before-database'
type State = Map<string, any>

// The old store: one table of sealed values.
export function readOldState(file: string, key: Buffer): State {
  const db = openDb(file)
  try {
    const rows = db.prepare('select k, v from kv').all() as { k: string; v: Buffer }[]
    return new Map(rows.map((r) => [r.k, JSON.parse(openValue(key, r.v))]))
  } finally { db.close() }
}

const walk = (dir: string): string[] => (existsSync(dir) ? readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? walk(join(dir, n)) : [join(dir, n)])) : [])
const rel = (from: string, file: string): string => relative(from, file).replace(/\\/g, '/')
const plain = (v: unknown): any => JSON.parse(JSON.stringify(v))
const isUtf8 = (b: Buffer): boolean => Buffer.from(b.toString('utf8'), 'utf8').equals(b)

interface Doc { ws: string; project: string; path: string; text: string; time: string; file: string }
interface AgentFile { ws: string; path: string; text: string; file: string }

// Which files are now database records. Everything else (attachments, files an agent was asked to make) stays a file.
function sortFiles(filesRoot: string, state: State): { docs: Doc[]; texts: AgentFile[] } {
  const docs: Doc[] = [], texts: AgentFile[] = []
  for (const file of walk(join(filesRoot, 'workspaces'))) {
    const [ws, area, ...rest] = rel(join(filesRoot, 'workspaces'), file).split('/')
    let target: { project: string; path: string } | null = null
    if (area === 'framework' && rest.length) {
      const bytes = readFileSync(file)
      if (isUtf8(bytes)) texts.push({ ws, path: rest.join('/'), text: bytes.toString('utf8'), file })
      continue
    }
    if (area === 'reports' && rest.length === 1 && rest[0].endsWith('.html')) target = { project: '', path: `reports/${rest[0]}` }
    if (area === 'projects' && rest.length > 1) {
      const [project, ...path] = rest
      const agents: string[] = (state.get(`ws:${ws}:workspace`)?.agents ?? []).map((a: { id: string }) => a.id)
      const ids = [...agents, ...Object.keys(state.get(`ws:${ws}:project:${project}`)?.checklists ?? {})]
      if (state.has(`ws:${ws}:project:${project}`) && isAppDocument(path.join('/'), ids)) target = { project, path: path.join('/') }
    }
    if (!target) continue
    const bytes = readFileSync(file)
    if (isUtf8(bytes)) docs.push({ ws, ...target, text: bytes.toString('utf8'), time: statSync(file).mtime.toISOString(), file })
  }
  return { docs, texts }
}

// Undo records of files that became documents now point at the documents.
function undoFor(changes: Change[], documents: Set<string>): Change[] {
  const text = (b: string | null): string | null => (b === null ? null : Buffer.from(b, 'base64').toString('utf8'))
  return changes.map((c) => (documents.has(c.path) ? { path: c.path, before: text(c.before), after: text(c.after), dirs: [], doc: true } : c))
}

const WS = /^ws:([^:]+):(workspace|project|events|session|usage)(?::(.+))?$/

function fill(db: Db, state: State, docs: Doc[], texts: AgentFile[]): void {
  const sessions: Session[] = []
  for (const [k, v] of state) {
    const m = WS.exec(k)
    if (k === 'settings') {
      for (const [name, value] of Object.entries(SettingsSchema.parse(v))) db.prepare('insert into settings values (?, ?)').run(name, JSON.stringify(value))
    } else if (k === 'limits') {
      for (const [kind, l] of Object.entries(v as Record<string, { utilization: number; resetsAt?: number }>)) db.prepare('insert into limits values (?, ?, ?)').run(kind, l.utilization, l.resetsAt ?? null)
    } else if (k.startsWith('undo:')) continue
    else if (m?.[2] === 'workspace') writeWorkspace(db, WorkspaceSchema.parse(v))
    else if (m?.[2] === 'project') writeProject(db, m[1], ProjectSchema.parse(v))
    else if (m?.[2] === 'events') for (const e of v) writeEvent(db, m[1], m[3], e)
    else if (m?.[2] === 'session') sessions.push(SessionSchema.parse(v))
    else if (m?.[2] === 'usage') for (const [day, tokens] of Object.entries(v as Record<string, number>)) db.prepare('insert into usage values (?, ?, ?)').run(m[1], day, tokens)
    else throw new Error(`MIGRATION_FAILED: unknown record ${k}`)
  }
  for (const s of sessions) writeSession(db, s)
  for (const d of docs) db.prepare('insert into documents values (?, ?, ?, ?, ?, ?)').run(d.ws, d.project, d.path, d.text, d.time, d.time)
  for (const t of texts) agentFiles(db, t.ws).put(t.path, t.text)
  for (const [k, v] of state) {
    if (!k.startsWith('undo:')) continue
    const owner = sessions.find((s) => s.messages.some((x) => x.id === k.slice(5)))
    const documents = new Set(docs.filter((d) => d.ws === owner?.workspaceId && d.project === owner?.projectId).map((d) => d.path))
    db.prepare('insert into undo values (?, ?)').run(k.slice(5), JSON.stringify(undoFor(v, documents)))
  }
}

// Reads everything back and compares it with what was there before.
function verify(db: Db, state: State, docs: Doc[], texts: AgentFile[]): void {
  const fail = (what: string): never => { throw new Error(`MIGRATION_FAILED: ${what} does not match`) }
  const same = (what: string, a: unknown, b: unknown): void => { if (!isDeepStrictEqual(plain(a), plain(b))) fail(what) }
  const count = (table: string): number => (db.prepare(`select count(*) as n from ${table}`).get() as { n: number }).n
  const total = { workspaces: 0, projects: 0, sessions: 0, messages: 0, events: 0, undo: 0 }
  // A checklist with no steps has no rows, which means the same thing.
  const steps = (p: Project): Project => ({ ...p, checklists: Object.fromEntries(Object.entries(p.checklists).filter(([, s]) => s.length)) })
  for (const [k, v] of state) {
    const m = WS.exec(k)
    if (k.startsWith('undo:')) total.undo++
    else if (m?.[2] === 'workspace') { total.workspaces++; same(k, readWorkspace(db, m[1]), WorkspaceSchema.parse(v)) }
    else if (m?.[2] === 'project') { total.projects++; same(k, steps(readProject(db, m[1], m[3])!), steps(ProjectSchema.parse(v))) }
    else if (m?.[2] === 'events') { total.events += v.length; same(k, readEvents(db, m[1], m[3]), v) }
    else if (m?.[2] === 'session') {
      const s = SessionSchema.parse(v)
      total.sessions++; total.messages += s.messages.length
      same(k, readSession(db, m[1], m[3]), s)
    } else if (m?.[2] === 'usage') {
      const rows = db.prepare('select day, tokens from usage where ws_id = ?').all(m[1]) as { day: string; tokens: number }[]
      same(k, Object.fromEntries(rows.map((r) => [r.day, r.tokens])), v)
    }
  }
  for (const [table, n] of Object.entries(total)) if (count(table) !== n) fail(`the number of ${table}`)
  if (count('documents') !== docs.length) fail('the number of documents')
  for (const d of docs) {
    const row = db.prepare('select text from documents where ws_id = ? and project_id = ? and path = ?').get(d.ws, d.project, d.path) as { text: string } | undefined
    if (row?.text !== readFileSync(d.file, 'utf8')) fail(`document ${d.path}`)
  }
  if (count('agent_files') !== texts.length) fail('the number of agent files')
  for (const t of texts) if (agentFiles(db, t.ws).get(t.path) !== readFileSync(t.file, 'utf8')) fail(`agent file ${t.path}`)
}

// Writes data.db from the old state and files, and checks it. Nothing old is changed here.
export function buildDatabase(file: string, key: Buffer, state: State, filesRoot: string): string[] {
  const { docs, texts } = sortFiles(filesRoot, state)
  const tmp = `${file}.tmp`
  const clean = (): void => { for (const s of ['', '-wal', '-shm']) rmSync(tmp + s, { force: true }) }
  clean()
  try {
    const db = openDb(tmp, key)
    try {
      createSchema(db)
      db.transaction(() => fill(db, state, docs, texts))()
    } finally { db.close() }
    const again = openDb(tmp, key) // checked from disk, the way the app will read it
    try {
      verify(again, state, docs, texts)
      again.pragma('journal_mode = DELETE')
    } finally { again.close() }
    renameSync(tmp, file)
  } catch (e) {
    clean()
    throw e
  }
  return [...docs, ...texts].map((x) => x.file)
}

function removeEmptyDirs(dir: string): void {
  if (!existsSync(dir)) return
  for (const n of readdirSync(dir)) if (statSync(join(dir, n)).isDirectory()) removeEmptyDirs(join(dir, n))
  if (!readdirSync(dir).length) try { rmdirSync(dir) } catch { /* in use: leave it */ }
}

// Runs at login. Does nothing for a new account or one already moved over.
export function migrateAccount(dir: string, key: Buffer): boolean {
  const oldDb = join(dir, 'simon.db'), target = join(dir, 'data.db'), files = join(dir, 'files')
  if (existsSync(target) || !existsSync(oldDb)) return false
  let backup = join(dir, BACKUP_DIR)
  for (let n = 2; existsSync(backup); n++) backup = join(dir, `${BACKUP_DIR}-${n}`)
  mkdirSync(backup, { recursive: true })
  for (const s of ['', '-wal', '-shm']) if (existsSync(oldDb + s)) cpSync(oldDb + s, join(backup, `simon.db${s}`))
  if (existsSync(files)) cpSync(files, join(backup, 'files'), { recursive: true, preserveTimestamps: true })

  const moved = buildDatabase(target, key, readOldState(oldDb, key), files)

  // The new database is checked and in place. What it now holds is taken out of the live folder; the backup keeps it all.
  for (const f of moved) rmSync(f, { force: true })
  for (const s of ['', '-wal', '-shm']) rmSync(oldDb + s, { force: true })
  removeEmptyDirs(join(files, 'workspaces'))
  return true
}
