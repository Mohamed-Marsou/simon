import { describe, it, expect } from 'vitest'
import { cleanTranscript, transcribe } from './stt'

describe('cleanTranscript', () => {
  it('removes sound tags and extra spaces', () => {
    expect(cleanTranscript(' [BLANK_AUDIO]  hello   world (music) ')).toBe('hello world')
  })
  it('returns empty for tags only', () => expect(cleanTranscript('[BLANK_AUDIO]')).toBe(''))
})

describe('transcribe', () => {
  it('returns empty text for audio shorter than 0.3 s without loading the model', async () => {
    expect(await transcribe('/nonexistent', new Float32Array(1000))).toBe('')
  })
  it('reports a missing model clearly', async () => {
    await expect(transcribe('/nonexistent', new Float32Array(16000))).rejects.toThrow('MODEL_MISSING')
  })
})
