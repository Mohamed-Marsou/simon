// Where the app keeps its state (projects, steps, chats, settings). Values are JSON.
// Production uses an encrypted SQLite file; tests and tools can use plain files.
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { openValue, sealValue } from './crypto'

export interface Kv {
  get(key: string): unknown | undefined
  set(key: string, value: unknown): void
  delete(key: string): void
  keys(prefix: string): string[]
  close(): void
}

// One small file per key. Used by tests.
export class FileKv implements Kv {
  constructor(private dir: string) { mkdirSync(dir, { recursive: true }) }
  private path(key: string): string { return join(this.dir, `${encodeURIComponent(key)}.json`) }
  get(key: string): unknown | undefined {
    const f = this.path(key)
    return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : undefined
  }
  set(key: string, value: unknown): void {
    const f = this.path(key)
    writeFileSync(`${f}.tmp`, JSON.stringify(value), 'utf8')
    renameSync(`${f}.tmp`, f)
  }
  delete(key: string): void { rmSync(this.path(key), { force: true }) }
  keys(prefix: string): string[] {
    return readdirSync(this.dir).filter((f) => f.endsWith('.json')).map((f) => decodeURIComponent(f.slice(0, -5))).filter((k) => k.startsWith(prefix))
  }
  close(): void {}
}

interface Db {
  prepare(sql: string): { get(...a: unknown[]): unknown; run(...a: unknown[]): unknown; all(...a: unknown[]): unknown[] }
  exec(sql: string): void
  pragma(s: string): unknown
  close(): void
}

// The real thing: a SQLite file where every value is encrypted with the account's key.
export class SqliteKv implements Kv {
  private db: Db
  constructor(file: string, private key: Buffer) {
    // Loaded here, not at the top, so tools that never open a database do not need the native module.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const Database = require('better-sqlite3') as new (f: string) => Db
    this.db = new Database(file)
    this.db.pragma('journal_mode = WAL')
    this.db.exec('create table if not exists kv (k text primary key, v blob not null)')
  }
  get(key: string): unknown | undefined {
    const row = this.db.prepare('select v from kv where k = ?').get(key) as { v: Buffer } | undefined
    return row ? JSON.parse(openValue(this.key, row.v)) : undefined
  }
  set(key: string, value: unknown): void {
    this.db.prepare('insert into kv (k, v) values (?, ?) on conflict(k) do update set v = excluded.v').run(key, sealValue(this.key, JSON.stringify(value)))
  }
  delete(key: string): void { this.db.prepare('delete from kv where k = ?').run(key) }
  keys(prefix: string): string[] {
    const like = `${prefix.replace(/[\\%_]/g, '\\$&')}%`
    return (this.db.prepare("select k from kv where k like ? escape '\\'").all(like) as { k: string }[]).map((r) => r.k)
  }
  close(): void { this.db.close() }
}
