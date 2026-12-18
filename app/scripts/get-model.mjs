// Downloads the local speech models into ./models.
// Usage: npm run get-model
import { mkdir, rename, stat } from 'node:fs/promises'
import { createWriteStream } from 'node:fs'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { dirname, join } from 'node:path'

const COMMON = ['config.json', 'generation_config.json', 'preprocessor_config.json', 'tokenizer.json', 'tokenizer_config.json']
// The small model is the fallback (CPU). The large one is used on a graphics card (about 1.6 GB).
const MODELS = {
  'whisper-base.en': { repo: 'Xenova/whisper-base.en', onnx: ['encoder_model_quantized.onnx', 'decoder_model_merged_quantized.onnx'] },
  'whisper-large-v3-turbo': { repo: 'onnx-community/whisper-large-v3-turbo', onnx: ['encoder_model_fp16.onnx', 'decoder_model_merged_q4.onnx'] }
}

for (const [name, { repo, onnx }] of Object.entries(MODELS)) {
  const out = join(process.cwd(), 'models', name)
  for (const f of [...COMMON, ...onnx.map((x) => `onnx/${x}`)]) {
    const dest = join(out, f)
    try { if ((await stat(dest)).size > 0) { console.log('have', name, f); continue } } catch {}
    const res = await fetch(`https://huggingface.co/${repo}/resolve/main/${f}`)
    if (!res.ok) throw new Error(`${f}: HTTP ${res.status}`)
    await mkdir(dirname(dest), { recursive: true })
    await pipeline(Readable.fromWeb(res.body), createWriteStream(`${dest}.part`))
    await rename(`${dest}.part`, dest)
    console.log('got ', name, f, ((await stat(dest)).size / 1e6).toFixed(1), 'MB')
  }
}
console.log('Models ready.')
