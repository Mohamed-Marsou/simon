import { existsSync } from 'node:fs'
import { join } from 'node:path'

// Local, offline speech-to-text (Whisper base.en via ONNX). Input: mono Float32 PCM at 16 kHz.
const MODEL_NAME = 'whisper-base.en'

type Recognizer = (audio: Float32Array, opts?: Record<string, unknown>) => Promise<{ text: string } | { text: string }[]>
let recognizer: Promise<Recognizer> | null = null

export function modelDir(root: string): string {
  return join(root, 'models', MODEL_NAME)
}

export function modelInstalled(root: string): boolean {
  const d = modelDir(root)
  return existsSync(join(d, 'onnx', 'encoder_model_quantized.onnx')) && existsSync(join(d, 'onnx', 'decoder_model_merged_quantized.onnx'))
}

async function load(root: string): Promise<Recognizer> {
  const { pipeline, env } = await import('@huggingface/transformers')
  env.allowRemoteModels = false
  env.allowLocalModels = true
  env.localModelPath = join(root, 'models')
  const p = await pipeline('automatic-speech-recognition', MODEL_NAME, { dtype: 'q8' })
  return p as unknown as Recognizer
}

export function warmUp(root: string): Promise<void> {
  if (!modelInstalled(root)) return Promise.reject(new Error('MODEL_MISSING'))
  recognizer ??= load(root)
  return recognizer.then(() => undefined)
}

export function cleanTranscript(raw: string): string {
  return raw
    .replace(/\[[^\]]*\]|\([^)]*\)/g, ' ') // [BLANK_AUDIO], (music) and similar tags
    .replace(/\s+/g, ' ')
    .trim()
}

export async function transcribe(root: string, audio: Float32Array): Promise<string> {
  if (audio.length < 16000 * 0.3) return '' // under 0.3 s: nothing to transcribe
  if (!modelInstalled(root)) throw new Error('MODEL_MISSING')
  recognizer ??= load(root)
  const run = await recognizer
  const out = await run(audio, { chunk_length_s: 30, stride_length_s: 5 })
  const text = Array.isArray(out) ? out.map((o) => o.text).join(' ') : out.text
  return cleanTranscript(text)
}
