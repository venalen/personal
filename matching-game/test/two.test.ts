import test from 'node:test'
import assert from 'node:assert/strict'
import { allMatches, CALL_MS, callLeft, isGame, isMatch, newGame, play, scoreOf, shuffle, type Game, type Player, type Triple } from '../src/game.ts'
import { format, parse } from '../src/save.ts'
import { bestOf, isFinish, lastNames } from '../src/history.ts'

const deal = () => newGame(shuffle(), 'two')
const call = (g: Game, player: Player, at = 0) => play(g, { type: 'call', player, at })
const pick = (g: Game, cards: readonly number[]) => cards.reduce((s, card) => play(s, { type: 'pick', card }), g)
const settle = (g: Game) => play(g, { type: 'settle' })
const good = (g: Game) => allMatches(g.board)[0]!
function bad({ board }: Game) {
  for (const c of board.slice(2)) if (!isMatch([board[0]!, board[1]!, c])) return [board[0]!, board[1]!, c] as Triple
  throw Error()
}
const scores = (g: Game) => [scoreOf(g.two!, 0), scoreOf(g.two!, 1)]

test('cards do nothing until someone calls, and the first call wins', () => {
  const g = deal()
  assert.equal(pick(g, good(g)), g)
  const called = call(g, 1, 100)
  assert.equal(call(called, 0, 101), called)
  assert.equal(call(called, 1, 102), called)
  assert.equal(called.two!.caller, 1)
})
test('a match scores for the caller and frees the next call', () => {
  const g = deal()
  const won = pick(call(g, 1), good(g))
  assert.equal(call(won, 0), won, 'no calls while the cards are leaving')
  const after = settle(won)
  assert.deepEqual([scores(after), after.two!.caller, after.found.length], [[0, 1], null, 1])
})
const fine = (g: Game, on = true) => play(g, { type: 'choose', choice: { penalty: on } })
const win = (g: Game, player: Player) => settle(pick(call(g, player), good(g)))

test('a wrong pick only ends the turn, unless the players chose a penalty', () => {
  const g = win(win(deal(), 0), 1)
  const miss = pick(call(g, 0), bad(g))
  assert.equal(pick(miss, [g.board[5]!]), miss, 'extra touches do nothing')
  assert.equal(play(miss, { type: 'expire' }), miss)
  assert.deepEqual([scores(settle(miss)), settle(miss).two!.caller, settle(miss).selected, settle(miss).two!.wrong], [[1, 1], null, [], [1, 0]])
  assert.deepEqual(scores(settle(pick(call(fine(g), 0), bad(g)))), [0, 1])
})
test('a score never goes below 0, and the next match still counts in full', () => {
  let g = fine(deal())
  for (let i = 0; i < 3; i++) g = settle(pick(call(g, 0), bad(g)))
  assert.deepEqual([scores(g), g.two!.wrong], [[0, 0], [3, 0]])
  assert.deepEqual(scores(win(g, 0)), [1, 0])
})
test('changing the penalty during a game keeps the scores so far', () => {
  let g = fine(win(win(deal(), 0), 0))
  g = settle(pick(call(g, 0), bad(g)))
  assert.deepEqual([scores(g), scores(fine(g, false))], [[1, 0], [1, 0]])
  const off = fine(g, false)
  assert.deepEqual(scores(fine(settle(pick(call(off, 0), bad(off))))), [1, 0])
})
test('running out of time counts as a wrong pick, but not after a third card', () => {
  const g = fine(win(deal(), 1))
  const late = play(pick(call(g, 1), good(g).slice(0, 2)), { type: 'expire' })
  assert.deepEqual([scores(late), late.two!.caller, late.selected], [[0, 0], null, []])
  assert.deepEqual(scores(play(call(fine(g, false), 1), { type: 'expire' })), [0, 1])
  const inTime = pick(call(g, 1), good(g))
  assert.equal(play(inTime, { type: 'expire' }), inTime)
  assert.equal(callLeft(call(g, 0, 2000).two!, 2000 + CALL_MS - 1), 1)
  assert.equal(callLeft(call(g, 0, 2000).two!, 99999), 0)
})
test('putting a game away during a call costs nothing', () => {
  const g = play(pick(call(deal(), 0), [deal().board[0]!]), { type: 'release' })
  assert.deepEqual([scores(g), g.two!.caller, g.selected], [[0, 0], null, []])
})
test('whole games can be saved at every step, and the scores add up', () => {
  for (let n = 0; n < 20; n++) {
    let g = deal()
    for (let i = 0; !g.done; i++) {
      const steps = [call(g, (i % 2) as Player)]
      steps.push(pick(steps[0]!, good(g)), settle(pick(steps[0]!, good(g))))
      for (const s of steps) assert.ok(isGame(JSON.parse(JSON.stringify(s))))
      g = steps.at(-1)!
    }
    assert.equal(scores(g)[0]! + scores(g)[1]!, g.found.length)
  }
})
test('a save from before two players keeps everything, and both Classic games stay apart', () => {
  const solo = newGame()
  const history = [{ id: 'a', at: 2, ms: 90000, hints: 0 }, { id: 's', at: 1, ms: 90000, hints: 0, mode: 'sprint', found: 9 }]
  const sprint = { game: newGame(shuffle(), 'sprint'), ms: 7 }
  const old = parse(JSON.stringify({ game: solo, elapsed: 4200, modes: { sprint }, streak: { count: 3, last: '2027-01-01' }, theme: 'lagoon', showTime: false, history }))
  assert.deepEqual([old.games.classic, old.times.classic, old.games.sprint, old.history, old.streak.count, old.theme, old.players], [solo, 4200, sprint.game, history, 3, 'lagoon', 1])
  const g = deal()
  const both = parse(format({ ...old, players: 2, games: { ...old.games, two: settle(pick(call(g, 0), good(g))) } }))
  assert.deepEqual([scores(both.games.two), both.games.classic, both.players], [[1, 0], solo, 2])
})
test('a two player result needs both scores and never counts as a best time', () => {
  const f = { id: 'a', at: 1, ms: 5, hints: 0, mode: 'two' as const, scores: [-1, 12] as [number, number] }
  assert.ok(isFinish(f) && !isFinish({ ...f, scores: undefined }) && !isFinish({ ...f, scores: [1] }))
  assert.deepEqual([bestOf([f]), bestOf([f], 'two')], [null, null])
})
test('changing seats changes nothing else, and is saved', () => {
  const g = fine(win(deal(), 1))
  const moved = play(g, { type: 'choose', choice: { beside: true } })
  assert.deepEqual(moved, { ...g, two: { ...g.two, beside: true } })
  const save = parse(null)
  assert.deepEqual(parse(format({ ...save, games: { ...save.games, two: moved } })).games.two, moved)
})
test('names are optional, and the next game starts with the last ones', () => {
  const f = { id: 'a', at: 1, ms: 5, hints: 0, mode: 'two' as const, scores: [3, 12] as [number, number] }
  const named = { ...f, names: ['Sam', ''] as [string, string] }
  assert.ok(isFinish(f) && isFinish(named))
  for (const names of [null, 'Sam', ['Sam'], ['Sam', 3]]) assert.ok(!isFinish({ ...f, names }))
  assert.deepEqual(lastNames([]), ['', ''])
  assert.deepEqual(lastNames([f, named, { ...f, names: ['Alex', 'Sam'] }]), ['Sam', ''])
  const save = parse(format({ ...parse(null), history: [named] }))
  assert.deepEqual(save.history, [named])
})
