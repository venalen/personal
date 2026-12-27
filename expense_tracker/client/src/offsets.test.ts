import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inputsToOffsets, offsetShares, offsetsToInputs } from './offsets.ts';

for (const cents of [500, -500, 1, -1, 1999, 0]) {
  test(`opening and saving an offset of ${cents} leaves it unchanged`, () => {
    const inputs = offsetsToInputs(cents, 0 - cents);
    assert.deepEqual(inputsToOffsets(inputs.user1, inputs.user2), {
      user1Cents: cents,
      user2Cents: 0 - cents,
    });
  });
}

test('nets the two boxes when both are filled in', () => {
  assert.deepEqual(inputsToOffsets('10', '4'), { user1Cents: 600, user2Cents: -600 });
});

test('shares always add up to the total', () => {
  assert.deepEqual(offsetShares(1001, 0), { user1Cents: 501, user2Cents: 500 });
  assert.deepEqual(offsetShares(1001, 500), { user1Cents: 1001, user2Cents: 0 });
  assert.deepEqual(offsetShares(10000, -500), { user1Cents: 4500, user2Cents: 5500 });
});
