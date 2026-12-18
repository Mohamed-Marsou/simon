import { useCallback, useEffect, useRef, useState } from 'react'

export type DictationState = 'idle' | 'starting' | 'recording' | 'transcribing'
const MAX_SECONDS = 60

async function toPcm16k(blob: Blob): Promise<Float32Array> {
  const ctx = new AudioContext({ sampleRate: 16000 })
  try {
    const decoded = await ctx.decodeAudioData(await blob.arrayBuffer())
    return decoded.getChannelData(0).slice()
  } finally {
    void ctx.close()
  }
}

export function useDictation(onText: (text: string) => void) {
  const [state, setState] = useState<DictationState>('idle')
  const [seconds, setSeconds] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const rec = useRef<MediaRecorder | null>(null)
  const chunks = useRef<Blob[]>([])
  const timer = useRef<number | undefined>(undefined)
  const onTextRef = useRef(onText)
  onTextRef.current = onText

  const finish = useCallback(async () => {
    window.clearInterval(timer.current)
    setState('transcribing')
    try {
      const pcm = await toPcm16k(new Blob(chunks.current, { type: 'audio/webm' }))
      const res = await window.simon.stt.transcribe(pcm)
      if (!res.ok) setError(res.error ?? 'FAILED')
      else if (!res.text) setError('EMPTY')
      else onTextRef.current(res.text)
    } catch {
      setError('FAILED')
    } finally {
      setState('idle')
    }
  }, [])

  const stop = useCallback(() => {
    if (rec.current && rec.current.state !== 'inactive') rec.current.stop()
  }, [])

  const start = useCallback(async () => {
    setError(null)
    if (!window.simon?.stt) { setError('NO_DESKTOP'); return }
    setState('starting')
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } })
      chunks.current = []
      const mr = new MediaRecorder(stream)
      mr.ondataavailable = (e) => { if (e.data.size) chunks.current.push(e.data) }
      mr.onstop = () => { stream.getTracks().forEach((t) => t.stop()); void finish() }
      rec.current = mr
      mr.start(250)
      setSeconds(0)
      setState('recording')
      const t0 = Date.now()
      timer.current = window.setInterval(() => {
        const s = (Date.now() - t0) / 1000
        setSeconds(s)
        if (s >= MAX_SECONDS) stop()
      }, 200)
    } catch {
      setError('NO_MIC')
      setState('idle')
    }
  }, [finish, stop])

  const toggle = useCallback(() => {
    if (state === 'idle') void start()
    else if (state === 'recording') stop()
  }, [state, start, stop])

  useEffect(() => () => { window.clearInterval(timer.current); if (rec.current?.state === 'recording') rec.current.stop() }, [])
  useEffect(() => { if (!error) return; const t = window.setTimeout(() => setError(null), 6000); return () => window.clearTimeout(t) }, [error])

  return { state, seconds, error, toggle }
}
