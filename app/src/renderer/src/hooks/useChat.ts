import { useCallback, useEffect, useRef, useState } from 'react'
import type { PendingApproval } from '../../../main/chat'

export type Limits = Record<string, { utilization: number; resetsAt?: number }>

// Tracks live replies from the engine. `tick` changes whenever saved data changed, so views reload.
export function useChat(onSettled: () => void) {
  const [streams, setStreams] = useState<Record<string, string>>({})
  const [skills, setSkills] = useState<Record<string, string[]>>({})
  const [error, setError] = useState<string | null>(null)
  const [tick, setTick] = useState(0)
  const [approvals, setApprovals] = useState<PendingApproval[]>([])
  const [limits, setLimits] = useState<Limits>({})
  const settled = useRef(onSettled)
  settled.current = onSettled

  useEffect(() => {
    void window.simon.chat.approvals().then(setApprovals)
    void window.simon.chat.limits().then(setLimits)
  }, [])

  useEffect(() => window.simon.chat.onEvent((e) => {
    if (e.type === 'approval') { setApprovals((a) => [...a.filter((x) => x.id !== e.approval.id), e.approval]); return }
    if (e.type === 'approval-closed') { setApprovals((a) => a.filter((x) => x.id !== e.id)); return }
    if (e.type === 'limits') { void window.simon.chat.limits().then(setLimits); return }
    if (e.type === 'handover' || e.type === 'mission' || e.type === 'dashboard') { setTick((t) => t + 1); return }
    if (e.type === 'skill') { setSkills((s) => ({ ...s, [e.sessionId]: [...new Set([...(s[e.sessionId] ?? []), e.name])] })); return }
    if (e.type === 'start') { setSkills((s) => ({ ...s, [e.sessionId]: [] })); setStreams((s) => ({ ...s, [e.sessionId]: '' })); setTick((t) => t + 1) } // your message is saved: show it now
    else if (e.type === 'reset') { setStreams((s) => ({ ...s, [e.sessionId]: '' })); setTick((t) => t + 1) }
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
  const respond = useCallback((id: string, allow: boolean) => { void window.simon.chat.respond(id, allow) }, [])
  return { streams, skills, error, tick, send, stop, approvals, respond, limits }
}
