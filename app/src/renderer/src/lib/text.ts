export function appendText(draft: string, spoken: string): string {
  const add = spoken.trim()
  if (!add) return draft
  if (!draft.trim()) return add
  return `${draft.replace(/\s+$/, '')} ${add}`
}

export function clock(seconds: number): string {
  const m = Math.floor(seconds / 60)
  const s = Math.floor(seconds % 60)
  return `${m}:${String(s).padStart(2, '0')}`
}

export function describeError(code: string | undefined): string {
  if (code?.includes('TOO_MANY_RUNNING')) return 'Three agents are already working. Wait for one to finish.'
  if (code?.toLowerCase().includes('authenticate')) return 'Not signed in to Claude. Run: claude auth login'
  if (code?.startsWith('ENGINE:')) return `The agent stopped: ${code.slice(7).replace(/_/g, ' ').toLowerCase()}`
  switch (code) {
    case 'MODEL_MISSING': return 'Speech model not installed. Run: npm run get-model'
    case 'NO_DESKTOP': return 'Voice works in the desktop app only.'
    case 'NO_MIC': return 'No microphone found, or access was blocked.'
    case 'EMPTY': return 'Did not catch anything. Try again.'
    default: return 'Voice failed. Try again.'
  }
}

export function when(iso: string, nowMs = Date.now()): string {
  const d = new Date(iso)
  const days = Math.floor((nowMs - d.getTime()) / 86_400_000)
  const hm = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
  if (days <= 0 && new Date(nowMs).getDate() === d.getDate()) return `Today, ${hm}`
  if (days <= 1) return 'Yesterday'
  return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })
}

export function untilReset(resetsAtSec: number | undefined, nowMs = Date.now()): string {
  if (!resetsAtSec) return ''
  const mins = Math.max(0, Math.round((resetsAtSec * 1000 - nowMs) / 60000))
  if (mins >= 2880) return `Resets in ${Math.round(mins / 1440)} days`
  if (mins >= 60) return `Resets in ${Math.floor(mins / 60)}h ${String(mins % 60).padStart(2, '0')}m`
  return `Resets in ${mins}m`
}

export function stepError(code: string | undefined): string {
  switch (code) {
    case 'STEP_BLOCKED': return 'A required step before this one is still open.'
    case 'REASON_REQUIRED': return 'Write a reason first.'
    case 'STEP_ALREADY_CLOSED': return 'That step is already closed. Reopen it first.'
    default: return 'Could not update the step.'
  }
}
