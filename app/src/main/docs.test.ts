import { describe, it, expect, beforeEach } from 'vitest'
import { existsSync, mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DataStore } from './store'
import { ChatService } from './chat'
import { MockEngine, type Engine, type RunArgs } from './engine'
import { DOC_TOOLS, docTools } from './docs'
import { decide } from './policy'
import { PIPELINE_PACK } from '../shared/templates'

let store: DataStore, id: string
beforeEach(() => {
  store = new DataStore(mkdtempSync(join(tmpdir(), 'simon-docs-')), undefined, undefined, PIPELINE_PACK)
  id = store.applyPlan(store.createProject('Clinic').id, { projectName: 'Clinic', summary: 'Online booking.', checklists: { scout: [{ title: 'A', required: true }] } }).id
})

describe('document tools', () => {
  it('lists, reads, searches and writes', () => {
    const d = docTools(store, id)
    expect(d.list()).toContain('brief.md')
    expect(d.read('brief.md')).toContain('Online booking')
    expect(d.search('online BOOKING')).toContain(`${id}/brief.md`)
    d.write('scout/report.md', 'Atlas is the main rival.')
    expect(store.readDoc(id, 'scout/report.md')).toBe('Atlas is the main rival.')
    expect(store.readDoc(id, 'INDEX.md')).toContain('scout/report.md')
    expect(d.changes()).toEqual([{ path: 'scout/report.md', before: null, after: 'Atlas is the main rival.', dirs: [], doc: true }])
    store.saveFramework({ playbook: { agentId: 'scout', name: 'Find', text: 'HOW TO FIND' } })
    expect(d.read('playbooks/scout/find.md')).toContain('HOW TO FIND')
  })
  it('refuses paths outside documents and the app\'s own documents', () => {
    const d = docTools(store, id)
    for (const bad of ['../x.md', 'a/b/c.md', 'x.exe', 'knowledge/offer.md', 'plan.md', 'notes.md', 'INDEX.md']) expect(() => d.write(bad, 'x')).toThrow()
    expect(() => docTools(store, null).write('a.md', 'x')).toThrow()
  })
  it('will not let an app document be written as a file', () => {
    const cwd = store.projectDir(id)
    expect(decide('Write', { file_path: join(cwd, 'scout/report.md') }, cwd, store.root, true, ['scout'])).toBe('deny')
    expect(decide('Write', { file_path: join(cwd, 'x/README.md') }, cwd, store.root, true, ['scout'])).toBe('allow')
    expect(decide(DOC_TOOLS.write, { path: 'a.md' }, cwd, store.root, false)).toBe('ask')
    expect(decide(DOC_TOOLS.read, { path: 'a.md' }, cwd, store.root, false)).toBe('allow')
  })
})

describe('documents in a chat', () => {
  it('saves a document, undoes it and redoes it', async () => {
    const chat = new ChatService(store, new MockEngine(), () => {})
    const s = store.createSession('scout', id)
    await chat.send(s.id, 'save a document')
    expect(store.readDoc(id, 'research.md')).toContain('Clinics book by phone')
    expect(existsSync(join(store.projectDir(id), 'research.md'))).toBe(false)
    expect(store.getSession(s.id)!.messages.at(-1)!.files).toEqual(['research.md'])
    await chat.send(s.id, 'undo')
    expect(store.listDocs(id)).not.toContain('research.md')
    await chat.send(s.id, 'redo')
    expect(store.readDoc(id, 'research.md')).toContain('Clinics book by phone')
  })
  it('tells the agent that records win and what changed since its last reply', async () => {
    const seen: RunArgs[] = []
    const inner = new MockEngine()
    const spy: Engine = { run: (a) => { seen.push(a); return inner.run(a) } }
    const chat = new ChatService(store, spy, () => {})
    const s = store.createSession('scout', id)
    await chat.send(s.id, 'hello')
    expect(seen[0].systemPrompt).toContain('the records win')
    expect(seen[0].systemPrompt).not.toContain('CHANGED SINCE')
    await new Promise((r) => setTimeout(r, 10))
    store.saveNotes(id, 'Budget changed.')
    await chat.send(s.id, 'and now?')
    expect(seen[1].systemPrompt).toMatch(/CHANGED SINCE YOUR LAST REPLY\nDocuments: [^\n]*notes\.md/)
  })
  it('exports the documents as files only when asked', () => {
    const out = mkdtempSync(join(tmpdir(), 'simon-out-'))
    expect(store.exportDocs(id, out)).toBe(store.listDocs(id).length)
    expect(readFileSync(join(out, 'brief.md'), 'utf8')).toContain('Online booking')
    expect(existsSync(join(store.projectDir(id), 'brief.md'))).toBe(false)
  })
})
