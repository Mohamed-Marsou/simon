import { existsSync } from 'node:fs'
import { join } from 'node:path'

// Local, offline speech-to-text (Whisper via ONNX). Input: mono Float32 PCM at 16 kHz.
// The large model runs on the graphics card; the small one on the processor is the fallback.
const MODELS = [
  { name: 'whisper-large-v3-turbo', device: 'dml', dtype: { encoder_model: 'fp16', decoder_model_merged: 'q4' }, files: ['encoder_model_fp16.onnx', 'decoder_model_merged_q4.onnx'], options: { language: 'english', task: 'transcribe' } },
  { name: 'whisper-base.en', device: 'cpu', dtype: 'q8', files: ['encoder_model_quantized.onnx', 'decoder_model_merged_quantized.onnx'], options: {} }
] as const

type Recognizer = (audio: Float32Array, opts?: Record<string, unknown>) => Promise<{ text: string } | { text: string }[]>
interface Loaded { run: Recognizer; name: string; options: Record<string, unknown> }
let loaded: Promise<Loaded> | null = null

export function modelDir(root: string, name = 'whisper-base.en'): string {
  return join(root, 'models', name)
}

const has = (root: string, m: (typeof MODELS)[number]): boolean => m.files.every((f) => existsSync(join(modelDir(root, m.name), 'onnx', f)))

export function modelInstalled(root: string): boolean {
  return MODELS.some((m) => has(root, m))
}

async function load(root: string): Promise<Loaded> {
  const { pipeline, env } = await import('@huggingface/transformers')
  env.allowRemoteModels = false
  env.allowLocalModels = true
  env.localModelPath = join(root, 'models')
  let failure: unknown = new Error('MODEL_MISSING')
  for (const m of MODELS.filter((x) => has(root, x))) {
    try {
      const p = await pipeline('automatic-speech-recognition', m.name, { dtype: m.dtype as never, device: m.device as never })
      const run = p as unknown as Recognizer
      await run(new Float32Array(16000), m.options) // the first pass on a graphics card is slow: do it now
      return { run, name: m.name, options: m.options }
    } catch (e) {
      failure = e
      console.error(`Speech model ${m.name} did not load:`, (e as Error).message)
    }
  }
  throw failure
}

export function warmUp(root: string): Promise<string> {
  if (!modelInstalled(root)) return Promise.reject(new Error('MODEL_MISSING'))
  loaded ??= load(root)
  loaded.catch(() => { loaded = null })
  return loaded.then((l) => l.name)
}

export function cleanTranscript(raw: string): string {
  return raw
    .replace(/\[[^\]]*\]|\([^)]*\)/g, ' ') // [BLANK_AUDIO], (music) and similar tags
    .replace(/\s+/g, ' ')
    .trim()
}

function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const next = [i]
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    row = next
  }
  return row[b.length]
}

// Fixes near-misses of names the owner listed. Only capitalised words with the same first letter are touched.
export function correctNames(text: string, names: string[]): string {
  const known = names.map((n) => n.trim()).filter((n) => n.length >= 4 && !/\s/.test(n))
  if (!known.length) return text
  return text.replace(/\p{Lu}[\p{L}'-]{2,}/gu, (word) => {
    const w = word.toLowerCase()
    const hit = known.find((n) => n[0].toLowerCase() === w[0] && distance(n.toLowerCase(), w) <= (n.length > 5 ? 2 : 1))
    return hit ?? word
  })
}

export async function transcribe(root: string, audio: Float32Array, names: string[] = []): Promise<string> {
  if (audio.length < 16000 * 0.3) return '' // under 0.3 s: nothing to transcribe
  await warmUp(root)
  const l = await loaded!
  const out = await l.run(audio, { chunk_length_s: 30, stride_length_s: 5, ...l.options })
  const text = Array.isArray(out) ? out.map((o) => o.text).join(' ') : out.text
  return correctNames(cleanTranscript(text), names)
}
