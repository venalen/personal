import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EVEN_SPLIT, savedShares, splitError, splitFromSaved, splitShares, splitToApi } from './splits.ts';

const offset = (offsetUser1: string, offsetUser2 = '') => ({ ...EVEN_SPLIT, mode: 'offset' as const, offsetUser1, offsetUser2 });
const savedOffset = (cents: number) => ({ split_mode: 'offset' as const, split_user1_percent: 50, split_offset_user1_cents: cents });

test('an offset comes off the total before the rest is split', () => {
  assert.deepEqual(splitShares(2000, offset('5')), { user1Cents: 1250, user2Cents: 750 });
  assert.deepEqual(splitShares(2000, offset('', '5')), { user1Cents: 750, user2Cents: 1250 });
  // $20 - $5 - $3 leaves $12, so $6 each on top
  assert.deepEqual(splitShares(2000, offset('5', '3')), { user1Cents: 1100, user2Cents: 900 });
  assert.deepEqual(splitShares(2000, offset('20')), { user1Cents: 2000, user2Cents: 0 });
  assert.deepEqual(splitShares(2000, offset('')), { user1Cents: 1000, user2Cents: 1000 });
});

test('percentages split the whole total', () => {
  assert.deepEqual(splitShares(2000, { ...EVEN_SPLIT, user1Percent: 25 }), { user1Cents: 500, user2Cents: 1500 });
  assert.deepEqual(splitToApi(2000, { ...EVEN_SPLIT, user1Percent: 25 }), { splitMode: 'percentage', splitUser1Percent: 25 });
});

test('rejects offsets that are negative or together exceed the total', () => {
  assert.equal(splitError(2000, offset('15', '5')), '');
  assert.match(splitError(2000, offset('15', '5.01')), /exceed/);
  assert.match(splitError(2000, offset('-1')), /negative/);
  assert.equal(splitError(2000, EVEN_SPLIT), '');
});

test('the saved offset gives the shares that were previewed', () => {
  for (const amount of [1, 2, 1001, 2000, 4999]) {
    for (const split of [offset('0'), offset('0.01'), offset('', '0.01'), offset(String(amount / 100)), offset('', String(amount / 100))]) {
      const saved = splitToApi(amount, split);
      assert.equal((saved.splitOffsetUser1Cents ?? NaN) + (saved.splitOffsetUser2Cents ?? NaN), 0);
      assert.deepEqual(savedShares(amount, savedOffset(saved.splitOffsetUser1Cents ?? NaN)), splitShares(amount, split));
    }
  }
});

test('a saved odd cent goes to whoever the server chose', () => {
  const even = { split_mode: 'percentage' as const, split_user1_percent: 50, split_offset_user1_cents: 0 };
  assert.deepEqual(savedShares(1001, { ...even, split_extra_to: 'user1' }), { user1Cents: 501, user2Cents: 500 });
  assert.deepEqual(savedShares(1001, { ...even, split_extra_to: 'user2' }), { user1Cents: 500, user2Cents: 501 });
  assert.deepEqual(savedShares(1001, { ...even, split_user1_percent: 25 }), { user1Cents: 250, user2Cents: 751 });
});

test('opening and saving any valid offset leaves it unchanged', () => {
  for (const amount of [1, 2, 7, 8, 1001, 2000]) {
    const half = Math.round(amount / 2);
    for (let cents = -half; cents <= amount - half; cents++) {
      const split = splitFromSaved(amount, savedOffset(cents));
      assert.equal(splitError(amount, split), '');
      assert.equal(splitToApi(amount, split).splitOffsetUser1Cents, cents);
    }
  }
});
