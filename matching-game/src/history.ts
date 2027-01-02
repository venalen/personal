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
