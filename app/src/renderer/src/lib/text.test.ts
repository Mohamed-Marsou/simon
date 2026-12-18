import { describe, it, expect } from 'vitest'
import { appendText, clock, describeError, untilReset } from './text'

describe('appendText', () => {
  it('fills an empty draft', () => expect(appendText('', ' hello there ')).toBe('hello there'))
  it('appends with one space', () => expect(appendText('first part  ', 'second part')).toBe('first part second part'))
  it('ignores empty speech', () => expect(appendText('keep', '   ')).toBe('keep'))
})
describe('clock', () => {
  it('formats seconds', () => { expect(clock(5)).toBe('0:05'); expect(clock(75)).toBe('1:15') })
})
describe('describeError', () => {
  it('explains sign-in problems', () => expect(describeError('ENGINE:Failed to authenticate')).toContain('claude auth login'))
  it('explains a missing model', () => expect(describeError('MODEL_MISSING')).toContain('get-model'))
  it('has a fallback', () => expect(describeError(undefined)).toMatch(/failed/))
})
describe('untilReset', () => {
  const now = Date.UTC(2026, 11, 18, 12, 0, 0)
  it('formats hours, minutes and days', () => {
    expect(untilReset(now / 1000 + 4 * 3600 + 53 * 60, now)).toBe('Resets in 4h 53m')
    expect(untilReset(now / 1000 + 20 * 60, now)).toBe('Resets in 20m')
    expect(untilReset(now / 1000 + 5 * 86400, now)).toBe('Resets in 5 days')
    expect(untilReset(undefined, now)).toBe('')
  })
})
