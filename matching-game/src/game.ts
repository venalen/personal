// The rules. No UI, no timers, no browser APIs.

/** 0..80. Each base-3 digit is one trait: count, shape, colour, fill. */
export type Card = number
export type Triple = [Card, Card, Card]
type Digit = 0 | 1 | 2
export type Traits = { count: Digit; shape: Digit; color: Digit; fill: Digit }

export const TRAITS = ['count', 'shape', 'color', 'fill'] as const

export function traits(card: Card): Traits {
  const digit = (place: number) => (Math.floor(card / place) % 3) as Digit
  return { count: digit(27), shape: digit(9), color: digit(3), fill: digit(1) }
}

/** The one card that completes a match with a and b. */
export function completes(a: Card, b: Card): Card {
  let card = 0
  for (const place of [27, 9, 3, 1]) {
    const x = Math.floor(a / place) % 3
    const y = Math.floor(b / place) % 3
    card += ((6 - x - y) % 3) * place
  }
  return card
}

export const isMatch = ([a, b, c]: Triple) => a !== b && completes(a, b) === c

/** The traits that stop three cards matching: two alike and one not. */
export function clashes(cards: Triple) {
  const all = cards.map(traits)
  return TRAITS.filter(t => new Set(all.map(c => c[t])).size === 2)
}

export function findMatch(board: readonly Card[]): Triple | null {
  for (let i = 0; i < board.length; i++)
    for (let j = i + 1; j < board.length; j++) {
      const c = completes(board[i]!, board[j]!)
      if (board.indexOf(c) > j) return [board[i]!, board[j]!, c]
    }
  return null
}

export function allMatches(board: readonly Card[]): Triple[] {
  const all: Triple[] = []
  for (let i = 0; i < board.length; i++)
    for (let j = i + 1; j < board.length; j++) {
      const c = completes(board[i]!, board[j]!)
      if (board.indexOf(c) > j) all.push([board[i]!, board[j]!, c])
    }
  return all
}

export function shuffle(random: () => number = Math.random): Card[] {
  const deck = Array.from({ length: 81 }, (_, i) => i)
  for (let i = 80; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[deck[i], deck[j]] = [deck[j]!, deck[i]!]
  }
  return deck
}

/** Each mode has its own rules for when a game ends and whether cards are replaced. */
/** `two` is Classic for two players. It is a mode of its own so that it never touches a solo game. */
export const MODES = ['classic', 'sprint', 'daily', 'two'] as const
export type Mode = (typeof MODES)[number]
/** A sprint is as many matches as you can find in this time. */
export const SPRINT_MS = 90000
export const DAILY_MATCHES = 5
/** Time a sprint loses for each wrong pick and each hint. */
export const PENALTY = { miss: 3000, hint: 5000 }

export type Player = 0 | 1
/** After calling, a player has this long to pick three cards. */
export const CALL_MS = 5000
/** What the players decide for themselves. The next game starts with the same. */
export type Choices = Pick<Duel, 'penalty' | 'beside'>
/** What a two player game adds. Scores are worked out from it. */
export type Duel = {
  /** Who found each match in `found`. */
  by: Player[]
  /** Wrong picks by each player, counting the times they ran out of time. */
  wrong: [number, number]
  /** Whether each of those costs a point. The players can change it during a game. */
  penalty: boolean
  /** Sitting side by side. Otherwise they sit across from each other. */
  beside: boolean
  /** Points each has lost so far. Kept apart from `wrong`, since a score never goes below 0. */
  lost: [number, number]
  /** Whose turn it is to pick. Nobody can pick until someone calls. */
  caller: Player | null
  /** The game's play time when they called, so a pause stops their countdown too. */
  since: number
}

export type Game = {
  mode: Mode
  /** The date of a daily board, as YYYY-MM-DD. */
  day?: string
  deck: Card[]
  board: Card[]
  selected: Card[]
  /** Set while three cards are picked, until `settle`. */
  verdict: 'match' | 'miss' | 'repeat' | null
  found: Triple[]
  misses: number
  hints: number
  hinted: Card[]
  /** How many times extra cards were dealt because the board had no match. */
  extraDeals: number
  done: boolean
  /** Only in a two player game. */
  two?: Duel
}

export type Action =
  | { type: 'pick'; card: Card }
  | { type: 'settle' }
  | { type: 'hint' }
  | { type: 'timeUp' }
  | { type: 'call'; player: Player; /** Play time so far, in ms. */ at: number }
  /** The caller ran out of time. */
  | { type: 'expire' }
  /** Ends a call at no cost, for a game put away in the middle of one. */
  | { type: 'release' }
  /** The players' choices, from now on. Points already lost stay lost. */
  | { type: 'choose'; choice: Partial<Choices> }
  | { type: 'new'; game: Game }

export const BOARD_SIZE = 12

export function newGame(deck: Card[] = shuffle(), mode: Mode = 'classic'): Game {
  return dealUntilPlayable({
    mode,
    deck: deck.slice(BOARD_SIZE), board: deck.slice(0, BOARD_SIZE),
    selected: [], verdict: null, found: [], misses: 0, hints: 0, hinted: [],
    extraDeals: 0, done: false,
    ...(mode === 'two' && { two: { by: [], wrong: [0, 0], penalty: false, beside: false, lost: [0, 0], caller: null, since: 0 } satisfies Duel }),
  })
}

/** Guarantees a match on the board, or ends the game. */
function dealUntilPlayable(game: Game): Game {
  let { deck, board, extraDeals } = game
  while (!findMatch(board) && deck.length) {
    board = [...board, ...deck.slice(0, 3)]
    deck = deck.slice(3)
    extraDeals++
  }
  return { ...game, deck, board, extraDeals, done: !findMatch(board) }
}

/** Refill gaps in place so the other cards stay put where they can. */
function removeMatch(game: Game): Game {
  const gone = new Set(game.selected)
  let deck = game.deck
  let board: Card[]
  if (game.board.length <= BOARD_SIZE && deck.length) {
    const fresh = deck.slice(0, 3)
    deck = deck.slice(3)
    board = game.board.map(c => (gone.has(c) ? fresh.shift()! : c))
  } else {
    const size = game.board.length - 3
    const movers = game.board.slice(size).filter(c => !gone.has(c))
    board = game.board.slice(0, size).map(c => (gone.has(c) ? movers.shift()! : c))
  }
  return dealUntilPlayable({
    ...game, deck, board, selected: [], verdict: null, hinted: [],
    found: [...game.found, game.selected as Triple],
  })
}

function settleMatch(game: Game): Game {
  const found = [...game.found, game.selected as Triple]
  // A daily board keeps its cards.
  if (game.mode === 'daily') return { ...game, found, selected: [], verdict: null, hinted: [], done: found.length === DAILY_MATCHES }
  if (game.two) return removeMatch({ ...game, two: { ...game.two, by: [...game.two.by, game.two.caller!], caller: null } })
  return removeMatch(game)
}

const same = (a: readonly Card[], b: readonly Card[]) => a.every(c => b.includes(c))

/** What is left of a sprint after this much play and its penalties. */
export const timeLeft = (game: Game, ms: number) =>
  Math.max(0, SPRINT_MS - ms - game.misses * PENALTY.miss - game.hints * PENALTY.hint)

export const scoreOf = ({ by, lost }: Duel, player: Player) =>
  by.filter(p => p === player).length - lost[player]

/** Whether a wrong pick now would cost the caller a point. */
export const atStake = (two: Duel) => two.penalty && two.caller !== null && scoreOf(two, two.caller) > 0

/** What is left of the caller's time to pick. */
export const callLeft = (two: Duel, ms: number) =>
  two.caller === null ? CALL_MS : Math.min(CALL_MS, Math.max(0, two.since + CALL_MS - ms))

/** Counts a wrong call against whoever made it. */
function blame(two: Duel): Duel {
  const wrong: Duel['wrong'] = [...two.wrong]
  const lost: Duel['lost'] = [...two.lost]
  wrong[two.caller!]++
  if (atStake(two)) lost[two.caller!]++
  return { ...two, wrong, lost }
}

export function play(game: Game, action: Action): Game {
  switch (action.type) {
    case 'new':
      return action.game
    case 'settle':
      if (game.verdict === 'match') return settleMatch(game)
      if (game.verdict) return { ...game, selected: [], verdict: null, ...(game.two && { two: { ...game.two, caller: null } }) }
      return game
    case 'timeUp':
      // A match picked just before the end still counts.
      return { ...play(game, { type: 'settle' }), selected: [], hinted: [], done: true }
    case 'call':
      // The first touch wins. Later ones change nothing until the turn is over.
      if (!game.two || game.done || game.verdict || game.two.caller !== null) return game
      return { ...game, two: { ...game.two, caller: action.player, since: action.at } }
    case 'expire':
      // A third card picked just in time has already decided the turn.
      if (!game.two || game.verdict || game.two.caller === null) return game
      return { ...game, selected: [], misses: game.misses + 1, two: { ...blame(game.two), caller: null } }
    case 'release':
      if (!game.two || game.verdict || game.two.caller === null) return game
      return { ...game, selected: [], two: { ...game.two, caller: null } }
    case 'choose':
      return game.two ? { ...game, two: { ...game.two, ...action.choice } } : game
    case 'pick': {
      if (game.two && (game.two.caller === null || game.verdict)) return game
      // A quick tap during the verdict counts toward the next pick.
      if (game.verdict) return play(play(game, { type: 'settle' }), action)
      if (game.done || !game.board.includes(action.card)) return game
      if (game.selected.includes(action.card))
        return { ...game, selected: game.selected.filter(c => c !== action.card) }
      const selected = [...game.selected, action.card]
      if (selected.length < 3) return { ...game, selected }
      const match = isMatch(selected as Triple)
      if (match && game.mode === 'daily' && game.found.some(t => same(t, selected)))
        return { ...game, selected, verdict: 'repeat' }
      return { ...game, selected, verdict: match ? 'match' : 'miss', misses: game.misses + (match ? 0 : 1), ...(game.two && !match && { two: blame(game.two) }) }
    }
    case 'hint': {
      if (game.done || game.two || game.verdict || game.hinted.length === 3) return game
      const answer = allMatches(game.board).find(t => game.mode !== 'daily' || !game.found.some(f => same(f, t)))!
      return { ...game, hints: game.hints + 1, hinted: answer.slice(0, game.hinted.length + 1) }
    }
  }
}

function isDuel({ two: d, found, selected, verdict }: Game) {
  return !!d && d.by.length === found.length && d.by.every(p => p === 0 || p === 1)
    && [d.wrong, d.lost].every(a => a.length === 2 && a.every(n => Number.isInteger(n) && n >= 0))
    && typeof d.penalty === 'boolean' && typeof d.beside === 'boolean' && Number.isFinite(d.since)
    && (d.caller === 0 || d.caller === 1 || d.caller === null && !selected.length && !verdict)
}

/** Checks a saved game: every card accounted for once. */
export function isGame(x: unknown): x is Game {
  const g = x as Game
  try {
    // A daily board keeps the cards of a found match.
    const daily = g.mode === 'daily'
    if (daily && !(g.found.every(t => t.every(c => g.board.includes(c)) && isMatch(t)) && g.board.length === BOARD_SIZE && allMatches(g.board).length === DAILY_MATCHES && typeof g.day === 'string')) return false
    const cards = daily ? g.board : [...g.deck, ...g.board, ...g.found.flat()]
    return MODES.includes(g.mode) && (g.mode === 'two' ? isDuel(g) : !g.two) && (daily || cards.length === 81) && new Set(cards).size === cards.length
      && cards.every(c => Number.isInteger(c) && c >= 0 && c < 81)
      && g.found.every(t => t.length === 3)
      && g.selected.every(c => g.board.includes(c)) && g.hinted.every(c => g.board.includes(c))
      && [g.misses, g.hints, g.extraDeals].every(Number.isFinite)
      && typeof g.done === 'boolean' && (g.verdict ? g.selected.length === 3 : g.selected.length < 3)
  } catch { return false }
}
