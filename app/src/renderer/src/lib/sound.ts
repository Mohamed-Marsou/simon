import type { Settings, } from '@shared/schema'
import { VOICES } from '@shared/voices'

// Small generated tones, so there are no audio files to licence.
const PACKS: Record<Exclude<Settings['soundPack'], 'off'>, { type: OscillatorType; done: number[]; ask: number[] }> = {
  soft: { type: 'sine', done: [660, 880], ask: [520, 520] },
  chime: { type: 'triangle', done: [784, 988, 1175], ask: [988, 740, 988] }
}

export function playSound(pack: Settings['soundPack'], kind: 'done' | 'ask'): void {
  if (pack === 'off') return
  const ctx = new AudioContext()
  const { type, [kind]: notes } = PACKS[pack]
  notes.forEach((f, i) => {
    const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + i * 0.11
    o.type = type; o.frequency.value = f
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.12, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22)
    o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + 0.25)
  })
  window.setTimeout(() => void ctx.close(), 900)
}

const MALE = /david|mark|george|guy|ryan|male(?!.*female)/i
const FEMALE = /zira|hazel|susan|aria|jenny|female/i

// Spoken replies use the voices installed in Windows until the app gets its own voice models.
export function speak(text: string, voiceId: string): void {
  const synth = window.speechSynthesis
  if (!synth) return
  synth.cancel()
  const voice = VOICES.find((v) => v.id === voiceId) ?? VOICES[0]
  const english = synth.getVoices().filter((v) => v.lang.startsWith('en'))
  const u = new SpeechSynthesisUtterance(text.slice(0, 600))
  u.voice = english.find((v) => (voice.gender === 'male' ? MALE : FEMALE).test(v.name)) ?? english[0] ?? null
  u.rate = 0.96; u.pitch = voice.gender === 'male' ? 0.85 : 1.05
  synth.speak(u)
}
