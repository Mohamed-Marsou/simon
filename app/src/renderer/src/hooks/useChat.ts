import { useCallback, useEffect, useRef, useState } from 'react'

// Tracks live replies from the engine. `tick` changes whenever saved data changed, so views reload.
export function useChat(onSettled: () => void) {
  const [streams, setStreams] = useState<Record<string, string>>({})
  const [error, setError] = useState<string | null>(null)
  const [tick, setTick] = useState(0)
  const settled = useRef(onSettled)
  settled.current = onSettled

  useEffect(() => window.simon.chat.onEvent((e) => {
    if (e.type === 'start') setStreams((s) => ({ ...s, [e.sessionId]: '' }))
    else if (e.type === 'delta') setStreams((s) => ({ ...s, [e.sessionId]: (s[e.sessionId] ?? '') + e.text }))
    else if (e.type === 'tool') setTick((t) => t + 1)
    else {
      if (e.type === 'error') setError(e.error)
      setStreams((s) => { const { [e.sessionId]: _drop, ...rest } = s; return rest })
      setTick((t) => t + 1)
      settled.current()
    }
  }), [])

  useEffect(() => { if (!error) return; const t = window.setTimeout(() => setError(null), 8000); return () => window.clearTimeout(t) }, [error])

  const send = useCallback(async (sessionId: string, text: string) => {
    const r = await window.simon.chat.send(sessionId, text)
    if (!r.ok) setError(r.error ?? 'FAILED')
  }, [])
  const stop = useCallback((sessionId: string) => { void window.simon.chat.stop(sessionId) }, [])
  return { streams, error, tick, send, stop }
}
