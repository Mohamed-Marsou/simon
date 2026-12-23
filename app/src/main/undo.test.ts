import { describe, it, expect, beforeEach } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { DataStore } from './store'
import { ChatService } from './chat'
import type { Engine, RunArgs } from './engine'
import { PIPELINE_PACK } from '../shared/templates'

let store: DataStore, chat: ChatService, dir: string, id: string, plan: { files: Record<string, string>; say: string }, seen: RunArgs
const engine: Engine = {
  run: async (a) => {
    seen = a
    for (const [name, text] of Object.entries(plan.files)) {
      const file = join(a.cwd, name)
      if (a.guard?.({ tool: 'Write', input: { file_path: file } }) === 'deny') continue
      mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, text)
    }
    a.onEvent({ type: 'text', text: plan.say })
  }
}
beforeEach(() => {
  store = new DataStore(mkdtempSync(join(tmpdir(), 'simon-undo-')), undefined, undefined, PIPELINE_PACK)
  chat = new ChatService(store, engine, () => {})
  id = store.createProject('Site').id
  dir = store.projectDir(id)
  plan = { files: {}, say: 'Done.' }
})
const last = (sid: string) => store.getSession(sid)!.messages.at(-1)!
const text = (name: string): string => readFileSync(join(dir, name), 'utf8')

describe('undo', () => {
  it('removes a new folder, restores a changed file, and can redo', async () => {
    writeFileSync(join(dir, 'keep.md'), 'old')
    plan.files = { 'x/y/README.md': 'hello', 'keep.md': 'new' }
    const s = store.createSession('scout', id)
    await chat.send(s.id, 'make it')
    const m = last(s.id)
    expect(m.files).toEqual(['x/y/README.md', 'keep.md'])
    await chat.send(s.id, 'Undo that.')
    expect(existsSync(join(dir, 'x'))).toBe(false)
    expect(text('keep.md')).toBe('old')
    expect(last(s.id).text).toContain('Undone: x/y/README.md, keep.md')
    chat.undo(s.id, m.id, 'redo')
    expect(text('x/y/README.md')).toBe('hello')
  })
  it('leaves a file alone when it was changed since', async () => {
    plan.files = { 'a.md': 'by agent' }
    const s = store.createSession('scout', id)
    await chat.send(s.id, 'make it')
    writeFileSync(join(dir, 'a.md'), 'edited by owner')
    expect(chat.undo(s.id, last(s.id).id, 'undo')).toEqual({ done: [], skipped: ['a.md'] })
    expect(text('a.md')).toBe('edited by owner')
  })
  it('lets the agent ask for the undo while it does the right thing instead', async () => {
    plan.files = { 'x/README.md': 'wrong place' }
    const s = store.createSession('scout', id)
    await chat.send(s.id, 'make it')
    plan = { files: { 'y/README.md': 'right place' }, say: 'Moved it.\n```simon-undo\n```' }
    await chat.send(s.id, 'sorry, that was a mistake, put it in y')
    expect(seen.systemPrompt).toContain('simon-undo')
    expect(existsSync(join(dir, 'x'))).toBe(false)
    expect(text('y/README.md')).toBe('right place')
    expect(last(s.id).text).toBe('Moved it.\n\nUndone: x/README.md')
    expect(last(s.id).files).toEqual(['y/README.md'])
  })
})
