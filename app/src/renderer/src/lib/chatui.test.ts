import { describe, it, expect } from 'vitest'
import { groupMessages } from './group'
import { secondsLeft } from './limit'
import type { Message } from '@shared/schema'

const m = (role: Message['role'], text: string): Message => ({ id: text, role, text, ts: '' })

describe('thinking block', () => {
  it('folds tool use in a row, and keeps handoff notes visible', () => {
    const out = groupMessages([m('user', 'u'), m('tool', 'a'), m('tool', 'b'), m('assistant', 'x'), m('tool', 'Note from the last session: n')])
    expect(out.map((i) => i.kind)).toEqual(['message', 'steps', 'message', 'note'])
  })
})

describe('recording time', () => {
  it('stays hidden until 15 seconds are left', () => {
    expect(secondsLeft(100, 180)).toBeNull()
    expect(secondsLeft(164, 180)).toBeNull()
    expect(secondsLeft(165, 180)).toBe(15)
    expect(secondsLeft(200, 180)).toBe(0)
  })
})
