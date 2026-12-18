// Downloads the local speech model (Whisper base.en, quantised) into ./models.
// Usage: npm run get-model
import { mkdir, writeFile, stat } from 'node:fs/promises'
import { dirname, join } from 'node:path'

const REPO = 'Xenova/whisper-base.en'
const OUT = join(process.cwd(), 'models', 'whisper-base.en')
const FILES = [
  'config.json', 'generation_config.json', 'preprocessor_config.json', 'tokenizer.json', 'tokenizer_config.json',
  'onnx/encoder_model_quantized.onnx', 'onnx/decoder_model_merged_quantized.onnx'
]

for (const f of FILES) {
  const dest = join(OUT, f)
  try { if ((await stat(dest)).size > 0) { console.log('have', f); continue } } catch {}
  const res = await fetch(`https://huggingface.co/${REPO}/resolve/main/${f}`)
  if (!res.ok) throw new Error(`${f}: HTTP ${res.status}`)
  await mkdir(dirname(dest), { recursive: true })
  const buf = Buffer.from(await res.arrayBuffer())
  await writeFile(dest, buf)
  console.log('got ', f, (buf.length / 1e6).toFixed(1), 'MB')
}
console.log('Model ready in', OUT)
