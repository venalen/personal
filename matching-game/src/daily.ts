// The daily board and its streak. The date alone decides the cards, so every
// phone deals the same board with no connection.
// Never change how a date becomes a board: that would change a day's puzzle.
import { allMatches, BOARD_SIZE, DAILY_MATCHES, shuffle, type Game } from './game.ts'

/** The phone's own date, so the board changes at local midnight. */
export function dayOf(d = new Date()) {
  const two = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`
}
export function dateOf(day: string) {
  const [y, m, d] = day.split('-').map(Number)
  return new Date(y!, m! - 1, d!)
}
function dayBefore(day: string) {
  const d = dateOf(day)
  d.setDate(d.getDate() - 1)
  return dayOf(d)
}

function randomFor(text: string) {
  let seed = 2166136261
  for (const ch of text) seed = Math.imul(seed ^ ch.charCodeAt(0), 16777619)
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32
  }
}

export function dailyGame(day: string): Game {
  const random = randomFor(`daily ${day}`)
  let board
  do board = shuffle(random).slice(0, BOARD_SIZE)
  while (allMatches(board).length !== DAILY_MATCHES)
  return { mode: 'daily', day, deck: [], board, selected: [], verdict: null, found: [], misses: 0, hints: 0, hinted: [], extraDeals: 0, done: false }
}

/** Kept apart from Past games, so deleting a row there cannot break it. */
export type Streak = { count: number; last: string }
export const extend = (s: Streak, day: string): Streak =>
  day <= s.last ? s : { count: s.last === dayBefore(day) ? s.count + 1 : 1, last: day }
export const streakOn = (s: Streak, today: string) => s.last === today || s.last === dayBefore(today) ? s.count : 0
