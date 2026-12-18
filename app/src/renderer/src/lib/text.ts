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
