import { describe, it, expect } from 'vitest'
import { VOICES, DEFAULT_VOICE_ID, VoiceSchema } from './voices'
import { SEED_WORKSPACE } from './seed'

describe('voices', () => {
  it('has a valid default male voice', () => {
    const v = VOICES.find((x) => x.id === DEFAULT_VOICE_ID)!
    expect(VoiceSchema.parse(v).gender).toBe('male')
  })
  it('every workspace points to an existing voice', () => {
    expect(VOICES.some((v) => v.id === SEED_WORKSPACE.voiceId)).toBe(true)
  })
})
