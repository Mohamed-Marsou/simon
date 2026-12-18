import { useCallback, useEffect, useRef, useState } from 'react'
import { cutPoint, isSilent, rms, RATE } from '../lib/segment'
import { baseLimit, EXTENSIONS, secondsLeft } from '../lib/limit'

export type DictationState = 'idle' | 'starting' | 'recording' | 'transcribing'
interface Take { parts: Float32Array[]; length: number; done: number; live: boolean; limit: number; extended: number; stop: () => void }

function slice(t: Take): Float32Array {
  const all = new Float32Array(t.length)
  let at = 0
  for (const p of t.parts) { all.set(p, at); at += p.length }
  return all.subarray(t.done)
}

// Live dictation: words are shown while you talk. Finished sentences go to the text box, the current one is a preview.
export function useDictation(onText: (text: string) => void) {
  const [state, setState] = useState<DictationState>('idle')
  const [left, setLeft] = useState<number | null>(null)
  const [canExtend, setCanExtend] = useState(true)
  const [levels, setLevels] = useState<number[]>([])
  const [preview, setPreview] = useState('')
  const [error, setError] = useState<string | null>(null)
  const take = useRef<Take | null>(null)
  const onTextRef = useRef(onText)
  onTextRef.current = onText

  const run = useCallback(async (t: Take) => {
    let heard = false
    const hear = async (audio: Float32Array): Promise<string> => {
      if (isSilent(audio)) return ''
      const res = await window.simon.stt.transcribe(audio.slice())
      if (!res.ok) throw new Error(res.error ?? 'FAILED')
      return res.text ?? ''
    }
    const fix = (text: string): void => { if (text) { heard = true; onTextRef.current(text) } setPreview('') }
    try {
      let seen = 0
      while (t.live) {
        const audio = slice(t)
        if (audio.length < RATE || t.length === seen) { await new Promise((r) => setTimeout(r, 150)); continue }
        seen = t.length
        const cut = cutPoint(audio)
        if (cut === null) { const text = await hear(audio); if (t.live) setPreview(text) }
        else { fix(await hear(audio.subarray(0, cut))); t.done += cut }
        await new Promise((r) => setTimeout(r, 150))
      }
      setState('transcribing')
      fix(await hear(slice(t)))
      if (!heard) setError('EMPTY')
    } catch (e) {
      const code = (e as Error).message
      setError(code === 'MODEL_MISSING' ? code : 'FAILED')
    } finally {
      t.stop()
      setPreview('')
      setLeft(null)
      setState('idle')
    }
  }, [])

  const stop = useCallback(() => { const t = take.current; if (t?.live) { t.live = false; t.stop() } }, [])

  const start = useCallback(async () => {
    setError(null)
    if (!window.simon?.stt) { setError('NO_DESKTOP'); return }
    setState('starting')
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } })
      const ctx = new AudioContext({ sampleRate: RATE })
      const source = ctx.createMediaStreamSource(stream)
      const node = ctx.createScriptProcessor(2048, 1, 1)
      let open = true
      const t: Take = {
        parts: [], length: 0, done: 0, live: true, limit: baseLimit(), extended: 0,
        stop: () => { if (!open) return; open = false; node.disconnect(); source.disconnect(); stream.getTracks().forEach((x) => x.stop()); void ctx.close() }
      }
      node.onaudioprocess = (e) => {
        if (!t.live) return
        const data = e.inputBuffer.getChannelData(0).slice()
        t.parts.push(data)
        t.length += data.length
        const half = data.length / 2
        setLevels((l) => [...l, ...[data.subarray(0, half), data.subarray(half)].map((x) => Math.min(1, rms(x) * 9))].slice(-160))
        setLeft(secondsLeft(t.length / RATE, t.limit))
        if (t.length >= RATE * t.limit) { t.live = false; t.stop() }
      }
      source.connect(node)
      node.connect(ctx.destination)
      take.current = t
      setLevels([]); setLeft(null); setCanExtend(true)
      setState('recording')
      void run(t)
    } catch {
      setError('NO_MIC')
      setState('idle')
    }
  }, [run])

  // One more minute, at most twice.
  const extend = useCallback(() => {
    const t = take.current
    if (!t?.live || t.extended >= EXTENSIONS) return
    t.extended++
    t.limit += 60
    setLeft(null)
    setCanExtend(t.extended < EXTENSIONS)
  }, [])

  const toggle = useCallback(() => {
    if (state === 'idle') void start()
    else if (state === 'recording') stop()
  }, [state, start, stop])

  useEffect(() => () => { const t = take.current; if (t) { t.live = false; t.stop() } }, [])
  useEffect(() => { if (!error) return; const t = window.setTimeout(() => setError(null), 6000); return () => window.clearTimeout(t) }, [error])

  return { state, left, canExtend, levels, preview, error, toggle, stop, extend }
}
