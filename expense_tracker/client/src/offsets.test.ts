import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inputsToOffsets, offsetsToInputs } from './offsets.ts';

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
