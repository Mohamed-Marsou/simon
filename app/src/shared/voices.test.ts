import { describe, it, expect } from 'vitest'
import { VOICES, DEFAULT_VOICE_ID, VoiceSchema } from './voices'
import { DEFAULT_WORKSPACES } from './workspace'

describe('voices', () => {
  it('has a valid default male voice', () => {
    const v = VOICES.find((x) => x.id === DEFAULT_VOICE_ID)!
    expect(VoiceSchema.parse(v).gender).toBe('male')
  })
  it('every workspace points to an existing voice', () => {
    for (const w of DEFAULT_WORKSPACES) expect(VOICES.some((v) => v.id === w.voiceId)).toBe(true)
  })
})
