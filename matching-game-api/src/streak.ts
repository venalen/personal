/** The Daily streak: how many days in a row, and the last of them as YYYY-MM-DD ('' if none). */
export type Streak = { count: number; last: string }

const DAY_MS = 24 * 60 * 60 * 1000
const dayNumber = (day: string) => Date.parse(`${day}T00:00:00Z`) / DAY_MS

export function isStreak(x: unknown): x is Streak {
  const s = x as Streak | null
  if (!s || !Number.isInteger(s.count) || s.count < 0 || s.count > 100_000 || typeof s.last !== 'string') return false
  if (s.last === '') return s.count === 0
  // Date.parse rolls 30 February over to March, so check it comes back the same.
  const n = /^\d{4}-\d{2}-\d{2}$/.test(s.last) ? dayNumber(s.last) : NaN
  return Number.isFinite(n) && new Date(n * DAY_MS).toISOString().slice(0, 10) === s.last
}

/** Joins two runs of days that touch or overlap, so a day played on a fresh
    install extends the saved streak. Otherwise the later run wins. */
export function joinStreaks(a: Streak, b: Streak): Streak {
  if (a.count === 0) return b
  if (b.count === 0) return a
  const [late, early] = a.last >= b.last ? [a, b] : [b, a]
  const end = dayNumber(late.last), earlyEnd = dayNumber(early.last)
  const start = end - late.count + 1
  if (earlyEnd < start - 1) return late
  return { count: end - Math.min(start, earlyEnd - early.count + 1) + 1, last: late.last }
}
