import test from 'node:test'
import assert from 'node:assert/strict'
import { allMatches, isGame, newGame, play, shuffle, timeLeft, type Game } from '../src/game.ts'
import { dailyGame, dayOf, extend, streakOn } from '../src/daily.ts'
import { format, parse } from '../src/save.ts'
import { bestOf, isFinish } from '../src/history.ts'

const take = (g: Game, cards: readonly number[]) => play(cards.reduce((s, card) => play(s, { type: 'pick', card }), g), { type: 'settle' })

test('a save from before modes keeps its game, time, settings and history', () => {
  const { mode: _, ...old } = take(newGame(), allMatches(newGame().board)[0]!)
  const history = [{ id: 'a', at: 2, ms: 90000, hints: 0 }, { id: 'b', at: 1, ms: 80000, hints: 2 }]
  const s = parse(JSON.stringify({ game: old, elapsed: 4200, theme: 'lagoon', showTime: false, history }))
  assert.deepEqual(s.games.classic, { ...old, mode: 'classic' })
  assert.deepEqual([s.times.classic, s.theme, s.showTime, s.history], [4200, 'lagoon', false, history])
  assert.equal(bestOf(s.history)?.id, 'a')
  assert.deepEqual(parse(format(s)), s)
})
test('a year of daily boards: five matches, repeatable, savable at every step', () => {
  for (let i = 0; i < 365; i++) {
    const day = dayOf(new Date(2027, 0, 1 + i))
    let g = dailyGame(day)
    assert.deepEqual(g, dailyGame(day))
    const all = allMatches(g.board)
    assert.equal(all.length, 5)
    for (const t of all) { assert.ok(!g.done && isGame(g)); g = take(g, t) }
    assert.ok(g.done && isGame(g))
  }
})
test('a daily match found twice counts once and is not a wrong pick', () => {
  const g = dailyGame('2027-01-02')
  const t = allMatches(g.board)[0]!
  const again = take(take(g, t), [...t].reverse())
  assert.deepEqual([again.found.length, again.misses, again.board], [1, 0, g.board])
})
test('daily hints never point at a match already found', () => {
  let g = dailyGame('2027-01-02')
  for (let n = 0; n < 5; n++) { for (let i = 0; i < 3; i++) g = play(g, { type: 'hint' }); g = take(g, g.hinted) }
  assert.ok(g.done)
})
test('a sprint ends when time is up, and a match just picked still counts', () => {
  let g = newGame(shuffle(), 'sprint')
  for (let i = 0; i < 12; i++) g = take(g, allMatches(g.board)[0]!)
  for (const card of allMatches(g.board)[0]!) g = play(g, { type: 'pick', card })
  const end = play(g, { type: 'timeUp' })
  assert.deepEqual([end.found.length, end.done, end.selected, isGame(end)], [13, true, [], true])
})
test('sprint penalties come off the clock, which stops at zero', () => {
  const g = { ...newGame(shuffle(), 'sprint'), misses: 2, hints: 1 }
  assert.equal(timeLeft(g, 30000), 49000)
  assert.equal(timeLeft(g, 85000), 0)
})
test('the best sprint has the most matches, and a sprint without a count is rejected', () => {
  const f = (id: string, at: number, found: number) => ({ id, at, ms: 90000, hints: 1, mode: 'sprint' as const, found })
  assert.equal(bestOf([f('c', 3, 9), f('b', 2, 9), f('a', 1, 4)], 'sprint')?.id, 'b')
  assert.ok(isFinish(f('a', 1, 0)) && !isFinish({ ...f('a', 1, 0), found: undefined }))
})
test('the streak grows by day, resets after a gap, and counts a day once', () => {
  let s = extend({ count: 0, last: '' }, '2027-02-28')
  s = extend(extend(s, '2027-03-01'), '2027-03-01')
  assert.equal(s.count, 2)
  assert.deepEqual([streakOn(s, '2027-03-02'), streakOn(s, '2027-03-03'), extend(s, '2027-03-03').count], [2, 0, 1])
})
