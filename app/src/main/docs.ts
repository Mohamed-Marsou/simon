// What an agent can do with the database: list, read, write and search documents. Writes are limited to the
// current project; the app's own documents cannot be overwritten; every write can be undone.
import { agentFiles } from './framework'
import type { DataStore } from './store'
import type { Change } from './undo'

export const DOC_TOOLS = { list: 'mcp__simon__list_documents', read: 'mcp__simon__read_document', write: 'mcp__simon__write_document', search: 'mcp__simon__search_documents' }

const TOP = ['INDEX.md', 'brief.md', 'brief-full.md', 'decisions.md', 'status.md', 'plan.md', 'notes.md']
const AGENT_DOC = /^(summary|report|earlier-summary|mission(-\d+)?)\.md$/
const APP_ONLY = ['INDEX.md', 'plan.md', 'status.md', 'notes.md']

// A document the app itself keeps: these live in the database, never as files.
export function isAppDocument(path: string, agentIds: string[]): boolean {
  const parts = path.split('/')
  return parts.length === 1 ? TOP.includes(parts[0]) : parts.length === 2 && agentIds.includes(parts[0]) && AGENT_DOC.test(parts[1])
}

const VALID = /^([a-z0-9][a-z0-9_-]*\/)?[A-Za-z0-9][A-Za-z0-9 _.-]*\.md$/

export interface DocTools {
  list(project?: string): string
  read(path: string, project?: string): string
  write(path: string, text: string): string
  search(query: string): string
  changes(): Change[]
}

export function docTools(store: DataStore, projectId: string | null): DocTools {
  const before = new Map<string, string | null>()
  const pick = (project?: string): string => {
    const id = project || projectId
    if (!id || !store.getProject(id)) throw new Error('There is no such project.')
    return id
  }
  const shared = (path: string): boolean => path.startsWith('playbooks/') || path.startsWith('knowledge/')
  return {
    list: (project) => {
      const id = project || projectId
      if (!id) return `Projects: ${store.listProjects().map((p) => p.id).join(', ') || 'none'}`
      return store.listDocs(pick(id)).join('\n') || 'No documents yet.'
    },
    read: (path, project) => {
      const text = shared(path) ? agentFiles(store.db, store.workspaceId).get(path) ?? null : store.getDoc(pick(project), path)
      if (text === null) throw new Error(`No document called ${path}.`)
      return text
    },
    write: (path, text) => {
      const id = pick()
      if (!VALID.test(path) || path.includes('..') || shared(path)) throw new Error('Use a path like report.md or scout/report.md.')
      if (APP_ONLY.includes(path)) throw new Error(`${path} is written by the app or the owner.`)
      if (!before.has(path)) before.set(path, store.getDoc(id, path))
      store.putDoc(id, path, text)
      store.writeIndex(store.getProject(id)!)
      return `Saved ${path}.`
    },
    search: (query) => store.searchDocs(query).map((h) => `${h.projectId}/${h.path}: ${h.line}`).join('\n') || 'Nothing found.',
    changes: () => [...before].flatMap(([path, was]) => {
      const now = projectId ? store.getDoc(projectId, path) : null
      return was === now ? [] : [{ path, before: was, after: now, dirs: [], doc: true }]
    })
  }
}
