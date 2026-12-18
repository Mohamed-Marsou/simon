// Recording time: 3 minutes, shown only near the end. It can be stretched by a minute twice.
export const EXTENSIONS = 2
export const WARN_AT = 15

export function baseLimit(): number {
  const test = Number(globalThis.localStorage?.getItem('simon.recordSeconds'))
  return test > 0 ? test : 180
}

export function secondsLeft(elapsed: number, limit: number): number | null {
  const left = Math.ceil(limit - elapsed)
  return left <= WARN_AT ? Math.max(0, left) : null
}
