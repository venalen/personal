import { isGame, newGame, type Game } from './game.ts'
import { isFinish, merge, type Finish } from './history.ts'

export type Save = {
  game: Game
  elapsed: number
  theme: string
  showTime: boolean
  /** Fastest finish with no hints, in ms. */
  best: number | null
  history: Finish[]
}
const KEY = 'matching-game.v1' // not the display name, so a rename keeps saves

export function load(): Save {
  let raw: Partial<Save> | undefined
  try { raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') ?? undefined } catch { /* storage is off */ }
  const kept = isGame(raw?.game)
  return {
    game: kept ? raw!.game! : newGame(),
    elapsed: kept && Number.isFinite(raw!.elapsed) ? raw!.elapsed! : 0,
    theme: typeof raw?.theme === 'string' ? raw.theme : 'auto',
    showTime: raw?.showTime !== false,
    best: typeof raw?.best === 'number' ? raw.best : null,
    history: Array.isArray(raw?.history) ? merge(raw.history.filter(isFinish), []) : [],
  }
}

export function store(save: Save) {
  try { localStorage.setItem(KEY, JSON.stringify(save)) } catch { /* play on without saving */ }
}
