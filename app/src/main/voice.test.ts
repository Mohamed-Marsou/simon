import { describe, it, expect } from 'vitest'
import { correctNames } from './stt'
import { cutPoint, isSilent, RATE } from '../renderer/src/lib/segment'

const sound = (seconds: number, level = 0.1): Float32Array => Float32Array.from({ length: RATE * seconds }, (_, i) => (i % 2 ? level : -level))
const join_ = (...p: Float32Array[]): Float32Array => Float32Array.from(p.flatMap((x) => [...x]))

describe('live dictation', () => {
  it('fixes a sentence at a pause and keeps listening otherwise', () => {
    expect(cutPoint(sound(2))).toBeNull()
    expect(cutPoint(sound(8))).toBeNull()
    expect(cutPoint(join_(sound(5), sound(1, 0)))).toBe(RATE * 6)
  })
  it('cuts a long run without pauses at its quietest moment', () => {
    const at = cutPoint(join_(sound(15), sound(1, 0), sound(4)))!
    expect(at).toBeGreaterThanOrEqual(RATE * 15); expect(at).toBeLessThanOrEqual(RATE * 16)
  })
  it('knows silence', () => { expect(isSilent(sound(2, 0))).toBe(true); expect(isSilent(sound(2))).toBe(false) })
})

describe('names', () => {
  it('corrects near misses of listed names only', () => {
    expect(correctNames('The clinic is Boraz in Casablanca', ['Boghaz'])).toBe('The clinic is Boghaz in Casablanca')
    expect(correctNames('We bought bread', ['Boghaz'])).toBe('We bought bread')
  })
})
