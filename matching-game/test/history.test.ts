import test from 'node:test'
import assert from 'node:assert/strict'
import { bestOf, isFinish, merge } from '../src/history.ts'

const f = (id: string, at: number) => ({ id, at, ms: 1000, hints: 0 })
test('merging keeps every game once, newest first', () => {
  assert.deepEqual(merge([f('b', 2), f('a', 1)], [f('c', 3), f('b', 2)]).map(x => x.id), ['c', 'b', 'a'])
})
test('damaged rows are rejected', () => {
  assert.ok(isFinish(f('a', 1)))
  for (const bad of [null, {}, { ...f('a', 1), ms: 'x' }, { ...f('a/b', 1) }]) assert.ok(!isFinish(bad))
})
test('the best game is the fastest without hints, and the earlier one on a tie', () => {
  const games = [{ ...f('hinted', 4), ms: 1, hints: 1 }, f('later', 3), f('first', 2), { ...f('slow', 1), ms: 2000 }]
  assert.equal(bestOf(games)?.id, 'first')
  assert.equal(bestOf(games.slice(0, 1)), null)
  assert.equal(bestOf([]), null)
})
