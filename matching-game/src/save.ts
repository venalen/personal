import { isGame, newGame, shuffle, type Game, type Mode } from './game.ts'
import { dailyGame, dayOf, type Streak } from './daily.ts'
import { isFinish, merge, type Finish } from './history.ts'

/** Each mode keeps its own game, so starting one never ends another. */
export type Save = {
  games: Record<Mode, Game>
  times: Record<Mode, number>
  streak: Streak
  theme: string
  showTime: boolean
  /** What the switch on Classic's card was last set to. */
  players: 1 | 2
  history: Finish[]
}
const KEY = 'matching-game.v1' // not the display name, so a rename keeps saves

/** The classic game stays where it was before there were modes: `game` and `elapsed`. */
type Stored = { game: Game; elapsed: number; modes: Partial<Record<Mode, { game: Game; ms: number }>>; streak: Streak; theme: string; showTime: boolean; players: 1 | 2; history: Finish[] }

export function parse(text: string | null): Save {
  let raw: Partial<Stored> | undefined
  try { raw = JSON.parse(text ?? 'null') ?? undefined } catch { /* damaged */ }
  const fresh: Record<Mode, () => Game> = { classic: () => newGame(), sprint: () => newGame(shuffle(), 'sprint'), daily: () => dailyGame(dayOf()), two: () => newGame(shuffle(), 'two') }
  const slot = (mode: Mode, game: unknown, ms: unknown): [Game, number] => {
    const g = game ? { ...game as Game, mode: (game as Partial<Game>).mode ?? 'classic' } : null
    return isGame(g) && g.mode === mode ? [g, Number.isFinite(ms) ? ms as number : 0] : [fresh[mode](), 0]
  }
  const classic = slot('classic', raw?.game, raw?.elapsed)
  const sprint = slot('sprint', raw?.modes?.sprint?.game, raw?.modes?.sprint?.ms)
  const daily = slot('daily', raw?.modes?.daily?.game, raw?.modes?.daily?.ms)
  const two = slot('two', raw?.modes?.two?.game, raw?.modes?.two?.ms)
  const s = raw?.streak
  return {
    games: { classic: classic[0], sprint: sprint[0], daily: daily[0], two: two[0] },
    times: { classic: classic[1], sprint: sprint[1], daily: daily[1], two: two[1] },
    streak: s && Number.isInteger(s.count) && typeof s.last === 'string' ? s : { count: 0, last: '' },
    theme: typeof raw?.theme === 'string' ? raw.theme : 'paper',
    showTime: raw?.showTime !== false,
    players: raw?.players === 2 ? 2 : 1,
    history: Array.isArray(raw?.history) ? merge(raw.history.filter(isFinish), []) : [],
  }
}

export function format({ games, times, ...rest }: Save) {
  const { sprint, daily, two } = games
  const stored: Stored = { ...rest, game: games.classic, elapsed: times.classic, modes: { sprint: { game: sprint, ms: times.sprint }, daily: { game: daily, ms: times.daily }, two: { game: two, ms: times.two } } }
  return JSON.stringify(stored)
}

export function load(): Save {
  let text = null
  try { text = localStorage.getItem(KEY) } catch { /* storage is off */ }
  return parse(text)
}

export function store(save: Save) {
  try { localStorage.setItem(KEY, format(save)) } catch { /* play on without saving */ }
}
