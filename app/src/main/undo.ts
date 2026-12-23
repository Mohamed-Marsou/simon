// Undo for what agents write. Before an agent saves a file we remember what was there, so the
// change can be taken back. A file that was changed again since is left alone.
import { existsSync, mkdirSync, readFileSync, rmdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, relative, resolve } from 'node:path'
import { inside } from './policy'

const MAX = 2_000_000 // bytes; bigger files are not kept

export interface Change {
  path: string // relative to the folder the agent works in, so it survives a project move
  before: string | null // base64; null = the file did not exist
  after: string | null
  dirs: string[] // folders that did not exist before, deepest first
}

const read = (f: string): string | null => (existsSync(f) && statSync(f).isFile() ? readFileSync(f).toString('base64') : null)
const rel = (cwd: string, f: string): string => relative(cwd, f).replace(/\\/g, '/')

export class Recorder {
  private seen = new Map<string, Omit<Change, 'after'>>()
  constructor(private cwd: string) {}

  // Called before every tool call. Only the first state of each file counts.
  before(tool: string, input: Record<string, unknown>): void {
    if ((tool !== 'Write' && tool !== 'Edit') || typeof input['file_path'] !== 'string') return
    const file = resolve(this.cwd, input['file_path'])
    const path = rel(this.cwd, file)
    if (!inside(this.cwd, file) || this.seen.has(path)) return
    if (existsSync(file) && statSync(file).size > MAX) return
    const dirs: string[] = []
    for (let d = dirname(file); inside(this.cwd, d) && !existsSync(d); d = dirname(d)) dirs.push(rel(this.cwd, d))
    this.seen.set(path, { path, before: read(file), dirs })
  }

  // What really changed. A refused or failed write leaves no trace.
  changes(): Change[] {
    return [...this.seen.values()].map((c) => ({ ...c, after: read(resolve(this.cwd, c.path)) })).filter((c) => c.after !== c.before)
  }
}

export function revert(cwd: string, changes: Change[], direction: 'undo' | 'redo'): { done: string[]; skipped: string[] } {
  const done: string[] = [], skipped: string[] = []
  for (const c of changes) {
    const file = resolve(cwd, c.path)
    const [from, to] = direction === 'undo' ? [c.after, c.before] : [c.before, c.after]
    if (!inside(cwd, file) || read(file) !== from) { skipped.push(c.path); continue }
    if (to === null) {
      rmSync(file, { force: true })
      for (const d of c.dirs) { try { rmdirSync(resolve(cwd, d)) } catch { break } } // only empty folders go
    } else {
      mkdirSync(dirname(file), { recursive: true })
      writeFileSync(file, Buffer.from(to, 'base64'))
    }
    done.push(c.path)
  }
  return { done, skipped }
}
