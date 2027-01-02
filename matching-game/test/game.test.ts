import test from 'node:test'
import assert from 'node:assert/strict'
import { clashes, completes, findMatch, isGame, isMatch, newGame, play, shuffle, traits, TRAITS, type Game, type Triple } from '../src/game.ts'

const rng = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32
}
const pickAll = (g: Game, cards: number[]) => cards.reduce((s, card) => play(s, { type: 'pick', card }), g)

test('the deck has 81 distinct cards', () => {
  assert.equal(new Set(shuffle().map(c => JSON.stringify(traits(c)))).size, 81)
})

test('a match means every trait is all the same or all different, for every triple', () => {
  let matches = 0
  for (let a = 0; a < 81; a++) for (let b = a + 1; b < 81; b++) for (let c = b + 1; c < 81; c++) {
    const t = [a, b, c].map(traits)
    const byRule = TRAITS.every(k => new Set(t.map(x => x[k])).size !== 2)
    assert.equal(isMatch([a, b, c]), byRule)
    assert.equal(clashes([a, b, c]).length === 0, byRule)
    if (byRule) matches++
  }
  assert.equal(matches, 1080)
})

test('findMatch agrees with trying every triple', () => {
  const r = rng(1)
  for (let n = 0; n < 500; n++) {
    const board = shuffle(r).slice(0, 12)
    const brute = board.some((a, i) => board.some((b, j) => j > i && board.indexOf(completes(a, b)) > j))
    const found = findMatch(board)
    assert.equal(!!found, brute)
    if (found) assert.ok(isMatch(found) && found.every(c => board.includes(c)))
  }
})

test('300 full games: no stuck board, no lost card, clean finish', () => {
  let extra = 0
  for (let seed = 0; seed < 300; seed++) {
    let g = newGame(shuffle(rng(seed)))
    while (!g.done) {
      assert.ok(isGame(g))
      assert.ok(g.board.length <= 21)
      const before = g.board
      const answer = findMatch(before)!
      g = play(pickAll(g, answer), { type: 'settle' })
      if (before.length === 12 && g.board.length >= 12)
        before.forEach((c, i) => answer.includes(c) || assert.equal(g.board[i], c, 'other cards stay put'))
    }
    extra += g.extraDeals
    assert.ok(isGame(g))
    assert.equal(g.deck.length, 0)
    assert.equal(findMatch(g.board), null)
    assert.equal(g.found.length * 3 + g.board.length, 81)
  }
  assert.ok(extra > 0, 'the extra deal was exercised')
})

test('a wrong pick counts once and leaves the board alone', () => {
  const g = newGame(shuffle(rng(5)))
  const [a, b] = g.board as Triple
  const c = g.board.find(x => x !== a && x !== b && !isMatch([a, b, x]))!
  const wrong = pickAll(g, [a, b, c])
  assert.equal(wrong.verdict, 'miss')
  const after = play(wrong, { type: 'settle' })
  assert.deepEqual([after.board, after.misses, after.selected], [g.board, 1, []])
})

test('tapping a picked card drops it, and a tap during the verdict carries on', () => {
  const g = newGame(shuffle(rng(7)))
  const answer = findMatch(g.board)!
  assert.deepEqual(pickAll(g, [answer[0], answer[0]]).selected, [])
  const other = g.board.find(c => !answer.includes(c))!
  const next = pickAll(g, [...answer, other])
  assert.equal(next.found.length, 1)
  assert.deepEqual(next.selected, [other])
})

test('three hints spell out a match, a fourth does nothing', () => {
  let g = newGame(shuffle(rng(9)))
  for (let i = 0; i < 4; i++) g = play(g, { type: 'hint' })
  assert.equal(g.hints, 3)
  assert.ok(isMatch(g.hinted as Triple))
})

test('a damaged save is rejected', () => {
  const g = newGame()
  assert.ok(isGame(JSON.parse(JSON.stringify(g))))
  for (const bad of [null, {}, { ...g, board: g.board.slice(1) }, { ...g, hints: undefined }]) assert.ok(!isGame(bad))
})
