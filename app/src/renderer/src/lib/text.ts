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
  switch (code) {
    case 'MODEL_MISSING': return 'Speech model not installed. Run: npm run get-model'
    case 'NO_DESKTOP': return 'Voice works in the desktop app only.'
    case 'NO_MIC': return 'No microphone found, or access was blocked.'
    case 'EMPTY': return 'Did not catch anything. Try again.'
    default: return 'Voice failed. Try again.'
  }
}
