import assert from 'node:assert/strict'
import test from 'node:test'
import { isStreak, joinStreaks } from '../src/streak.ts'

const s = (count: number, last: string) => ({ count, last })

test('runs that touch or overlap join, in either order', () => {
  const cases = [
    [s(12, '2027-01-01'), s(1, '2027-01-02'), s(13, '2027-01-02')], // fresh install, today already played
    [s(12, '2027-01-02'), s(1, '2027-01-02'), s(12, '2027-01-02')],
    [s(5, '2026-12-31'), s(3, '2027-01-02'), s(7, '2027-01-02')],
    [s(12, '2026-12-31'), s(1, '2027-01-02'), s(1, '2027-01-02')], // missed a day
    [s(2, '2028-02-28'), s(1, '2028-02-29'), s(3, '2028-02-29')],
    [s(0, ''), s(4, '2027-01-02'), s(4, '2027-01-02')],
    [s(0, ''), s(0, ''), s(0, '')],
  ] as const
  for (const [a, b, joined] of cases) {
    assert.deepEqual(joinStreaks(a, b), joined)
    assert.deepEqual(joinStreaks(b, a), joined)
  }
})

test('only real streaks are accepted', () => {
  for (const ok of [s(0, ''), s(3, '2027-01-02')]) assert.ok(isStreak(ok))
  for (const bad of [null, {}, s(-1, '2027-01-02'), s(1.5, '2027-01-02'), s(1, ''), s(1, '2027-02-30'), s(1, '2027-13-01'), s(1, 'today')]) assert.ok(!isStreak(bad))
})
