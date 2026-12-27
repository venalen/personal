import { test } from 'node:test';
import assert from 'node:assert/strict';
import { today } from './dates.ts';

test('uses the local date, not the UTC date', () => {
  const original = process.env.TZ;
  try {
    process.env.TZ = 'America/Los_Angeles';
    assert.equal(today(new Date('2026-12-28T04:00:00Z')), '2026-12-27'); // 8pm on the 27th
    process.env.TZ = 'Asia/Tokyo';
    assert.equal(today(new Date('2026-12-31T16:00:00Z')), '2027-01-01'); // 1am on the 1st
  } finally {
    if (original === undefined) delete process.env.TZ;
    else process.env.TZ = original;
  }
});
