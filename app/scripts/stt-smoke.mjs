// Transcribes a 16 kHz mono 16-bit wav with the same model the app uses.
// Usage: npm run test:stt -- path/to/file.wav "expected words"
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { pipeline, env } from '@huggingface/transformers'

const [, , wavPath, expected = ''] = process.argv
const buf = await readFile(wavPath)
let off = 12, dataStart = 0, dataLen = 0
while (off < buf.length - 8) {
  const id = buf.toString('ascii', off, off + 4), size = buf.readUInt32LE(off + 4)
  if (id === 'fmt ') { const rate = buf.readUInt32LE(off + 12), ch = buf.readUInt16LE(off + 10); if (rate !== 16000 || ch !== 1) throw new Error(`need 16 kHz mono, got ${rate} Hz ${ch} ch`) }
  if (id === 'data') { dataStart = off + 8; dataLen = size; break }
  off += 8 + size
}
const pcm = new Float32Array(dataLen / 2)
for (let i = 0; i < pcm.length; i++) pcm[i] = buf.readInt16LE(dataStart + i * 2) / 32768

env.allowRemoteModels = false
env.localModelPath = join(process.cwd(), 'models')
const t0 = Date.now()
const large = !process.env.STT_SMALL
const asr = large
  ? await pipeline('automatic-speech-recognition', 'whisper-large-v3-turbo', { device: 'dml', dtype: { encoder_model: 'fp16', decoder_model_merged: 'q4' } })
  : await pipeline('automatic-speech-recognition', 'whisper-base.en', { dtype: 'q8' })
const t1 = Date.now()
const opts = { chunk_length_s: 30, ...(large ? { language: 'english', task: 'transcribe' } : {}) }
let out = await asr(pcm, opts)
const t2 = Date.now()
out = await asr(pcm, opts)
console.log(`first pass ${t2 - t1} ms, second pass ${Date.now() - t2} ms`)
const text = out.text.trim()
console.log(`loaded ${t1 - t0} ms, transcribed ${Date.now() - t1} ms (${(pcm.length / 16000).toFixed(1)} s of audio)`)
console.log('heard:   ', text)
if (expected) {
  const norm = (s) => s.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean)
  const want = norm(expected), got = new Set(norm(text))
  const hit = want.filter((w) => got.has(w)).length
  console.log(`matched ${hit}/${want.length} expected words`)
  process.exit(hit / want.length >= 0.8 ? 0 : 1)
}
