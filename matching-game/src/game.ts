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
export const MODES = ['classic', 'sprint', 'daily'] as const
export type Mode = (typeof MODES)[number]
/** A sprint is as many matches as you can find in this time. */
export const SPRINT_MS = 90000
export const DAILY_MATCHES = 5
/** Time a sprint loses for each wrong pick and each hint. */
export const PENALTY = { miss: 3000, hint: 5000 }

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
}

export type Action =
  | { type: 'pick'; card: Card }
  | { type: 'settle' }
  | { type: 'hint' }
  | { type: 'timeUp' }
  | { type: 'new'; game: Game }

export const BOARD_SIZE = 12

export function newGame(deck: Card[] = shuffle(), mode: Mode = 'classic'): Game {
  return dealUntilPlayable({
    mode,
    deck: deck.slice(BOARD_SIZE), board: deck.slice(0, BOARD_SIZE),
    selected: [], verdict: null, found: [], misses: 0, hints: 0, hinted: [],
    extraDeals: 0, done: false,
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
  return removeMatch(game)
}

const same = (a: readonly Card[], b: readonly Card[]) => a.every(c => b.includes(c))

/** What is left of a sprint after this much play and its penalties. */
export const timeLeft = (game: Game, ms: number) =>
  Math.max(0, SPRINT_MS - ms - game.misses * PENALTY.miss - game.hints * PENALTY.hint)

export function play(game: Game, action: Action): Game {
  switch (action.type) {
    case 'new':
      return action.game
    case 'settle':
      if (game.verdict === 'match') return settleMatch(game)
      if (game.verdict) return { ...game, selected: [], verdict: null }
      return game
    case 'timeUp':
      // A match picked just before the end still counts.
      return { ...play(game, { type: 'settle' }), selected: [], hinted: [], done: true }
    case 'pick': {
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
      return { ...game, selected, verdict: match ? 'match' : 'miss', misses: game.misses + (match ? 0 : 1) }
    }
    case 'hint': {
      if (game.done || game.verdict || game.hinted.length === 3) return game
      const answer = allMatches(game.board).find(t => game.mode !== 'daily' || !game.found.some(f => same(f, t)))!
      return { ...game, hints: game.hints + 1, hinted: answer.slice(0, game.hinted.length + 1) }
    }
  }
}

/** Checks a saved game: every card accounted for once. */
export function isGame(x: unknown): x is Game {
  const g = x as Game
  try {
    // A daily board keeps the cards of a found match.
    const daily = g.mode === 'daily'
    if (daily && !(g.found.every(t => t.every(c => g.board.includes(c)) && isMatch(t)) && g.board.length === BOARD_SIZE && allMatches(g.board).length === DAILY_MATCHES && typeof g.day === 'string')) return false
    const cards = daily ? g.board : [...g.deck, ...g.board, ...g.found.flat()]
    return MODES.includes(g.mode) && (daily || cards.length === 81) && new Set(cards).size === cards.length
      && cards.every(c => Number.isInteger(c) && c >= 0 && c < 81)
      && g.found.every(t => t.length === 3)
      && g.selected.every(c => g.board.includes(c)) && g.hinted.every(c => g.board.includes(c))
      && [g.misses, g.hints, g.extraDeals].every(Number.isFinite)
      && typeof g.done === 'boolean' && (g.verdict ? g.selected.length === 3 : g.selected.length < 3)
  } catch { return false }
}
