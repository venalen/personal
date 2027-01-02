// Finished games. Kept on the phone with the rest of the save.

import { MODES, type Mode } from './game.ts'

export type Finish = { id: string; /** When it ended, epoch ms. */ at: number; ms: number; hints: number; /** Missing on games from before there were modes: classic. */ mode?: Mode; /** Matches found. Only a sprint has it. */ found?: number; /** Both scores, near player first. Only a two player game has them. */ scores?: [number, number]; /** Who played, in the same order. Empty if not given. Missing on games from before there were names. */ names?: [string, string] }

export function isFinish(x: unknown): x is Finish {
  const f = x as Finish | null
  return !!f && typeof f.id === 'string' && /^[\w-]+$/.test(f.id)
    && [f.at, f.ms, f.hints].every(n => Number.isFinite(n) && n >= 0)
    && (f.mode === undefined || MODES.includes(f.mode))
    && (f.mode !== 'sprint' || Number.isInteger(f.found) && f.found! >= 0)
    && (f.mode !== 'two' || Array.isArray(f.scores) && f.scores.length === 2 && f.scores.every(Number.isInteger))
    && (f.names === undefined || Array.isArray(f.names) && f.names.length === 2 && f.names.every(n => typeof n === 'string'))
}

/** Both lists joined, newest first, each game once. */
export function merge(a: readonly Finish[], b: readonly Finish[]): Finish[] {
  return [...new Map([...a, ...b].map(f => [f.id, f])).values()].sort((x, y) => y.at - x.at)
}

export const modeOf = (f: Finish): Mode => f.mode ?? 'classic'

/** What the last two player game was given, to start the next one with. */
export const lastNames = (games: readonly Finish[]): [string, string] => games.find(g => g.names)?.names ?? ['', '']

/** The fastest game of one mode without hints, or the sprint with the most matches. Hints already cost a sprint time.
    Two player games have no best, since their scores depend on who played.
    On a tie, the one played first. */
export function bestOf(games: readonly Finish[], mode: Mode = 'classic'): Finish | null {
  if (mode === 'two') return null
  const own = games.filter(g => modeOf(g) === mode)
  return (mode === 'sprint'
    ? own.filter(g => g.found! > 0).sort((a, b) => b.found! - a.found! || a.at - b.at)
    : own.filter(g => g.hints === 0).sort((a, b) => a.ms - b.ms || a.at - b.at))[0] ?? null
}
