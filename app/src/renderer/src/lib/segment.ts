// Decides where live dictation can be cut: finished speech is fixed, the rest keeps updating.
export const RATE = 16000
const QUIET = 0.012

export function rms(a: Float32Array): number {
  let sum = 0
  for (let i = 0; i < a.length; i++) sum += a[i] * a[i]
  return a.length ? Math.sqrt(sum / a.length) : 0
}

export function isSilent(a: Float32Array): boolean {
  const step = RATE / 5
  for (let i = 0; i < a.length; i += step) if (rms(a.subarray(i, i + step)) >= QUIET) return false
  return true
}

// Returns how many samples are ready to be fixed, or null to keep listening.
export function cutPoint(a: Float32Array): number | null {
  if (a.length >= RATE * 4 && rms(a.subarray(a.length - RATE * 0.7)) < QUIET) return a.length
  if (a.length < RATE * 18) return null
  // A long run without a pause: cut at the quietest moment in the last five seconds.
  const step = RATE / 5
  let best = a.length, low = Infinity
  for (let i = a.length - RATE * 5; i + step <= a.length; i += step) {
    const v = rms(a.subarray(i, i + step))
    if (v < low) { low = v; best = i + step / 2 }
  }
  return best
}
