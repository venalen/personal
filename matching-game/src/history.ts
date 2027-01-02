// Finished games. Kept on the phone with the rest of the save.

export type Finish = { id: string; /** When it ended, epoch ms. */ at: number; ms: number; hints: number }

export function isFinish(x: unknown): x is Finish {
  const f = x as Finish | null
  return !!f && typeof f.id === 'string' && /^[\w-]+$/.test(f.id)
    && [f.at, f.ms, f.hints].every(n => Number.isFinite(n) && n >= 0)
}

/** Both lists joined, newest first, each game once. */
export function merge(a: readonly Finish[], b: readonly Finish[]): Finish[] {
  return [...new Map([...a, ...b].map(f => [f.id, f])).values()].sort((x, y) => y.at - x.at)
}

/** The fastest game finished without hints. On a tie, the one played first. */
export function bestOf(games: readonly Finish[]): Finish | null {
  return games.filter(g => g.hints === 0).sort((a, b) => a.ms - b.ms || a.at - b.at)[0] ?? null
}
