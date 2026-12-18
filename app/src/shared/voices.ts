import { z } from 'zod'

export const VoiceSchema = z.object({
  id: z.string(),
  name: z.string(),
  gender: z.enum(['male', 'female']),
  description: z.string(),
  model: z.string().nullable() // speech model file, filled in when the voice spike is done
})
export type Voice = z.infer<typeof VoiceSchema>

// Two voices for now. More are added later.
export const VOICES: Voice[] = [
  { id: 'simon', name: 'Simon', gender: 'male', description: 'Calm, strong. The default voice.', model: null },
  { id: 'female-1', name: 'Female voice', gender: 'female', description: 'Name to be picked later.', model: null }
]

export const DEFAULT_VOICE_ID = 'simon'
