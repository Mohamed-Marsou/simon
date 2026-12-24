// What an agent may do without asking. Reading stays inside Simon's data; saving stays inside the project.
import { isAbsolute, relative, resolve } from 'node:path'
import { DOC_TOOLS, isAppDocument } from './docs'

export type Verdict = 'allow' | 'ask' | 'deny'

export function inside(root: string, path: string): boolean {
  const r = relative(resolve(root), resolve(path))
  return r === '' || (!r.startsWith('..') && !isAbsolute(r))
}

export function decide(tool: string, input: Record<string, unknown>, cwd: string, readRoot: string, free: boolean, agentIds: string[] = []): Verdict {
  const text = (k: string): string => (typeof input[k] === 'string' ? (input[k] as string) : '')
  if (tool === DOC_TOOLS.list || tool === DOC_TOOLS.read || tool === DOC_TOOLS.search) return 'allow'
  if (tool === DOC_TOOLS.write) return free ? 'allow' : 'ask'
  if (tool === 'Read' || tool === 'Glob' || tool === 'Grep') {
    const paths = [text('file_path'), text('path'), tool === 'Glob' ? text('pattern') : text('glob')].filter(Boolean)
    return paths.every((p) => inside(readRoot, resolve(cwd, p)) && !(p.includes('..') && p.includes('*'))) ? 'allow' : 'deny'
  }
  if (tool === 'WebSearch' || tool === 'WebFetch') return free ? 'allow' : 'ask'
  if (tool === 'Write' || tool === 'Edit') {
    const target = resolve(cwd, text('file_path') || '.')
    if (!inside(cwd, target)) return 'deny'
    // The app's own documents live in the database: a file with that name would never be read.
    if (isAppDocument(relative(resolve(cwd), target).replace(/\\/g, '/'), agentIds)) return 'deny'
    return free && target.toLowerCase().endsWith('.md') ? 'allow' : 'ask'
  }
  return 'ask'
}
