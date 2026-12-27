import { describe, it, expect } from 'vitest';
import { api } from './client';
import pool from '../db';
import { validateOffsets } from '../splits';

const rule = { description: 'Rent', amount: 10, paidBy: 'user1', dayOfMonth: 1, startDate: '2020-01-01' };

/** YYYY-MM-DD for a day in the month `offset` months from now. */
function monthDay(offset: number, day: number): string {
  const now = new Date();
  const d = new Date(now.getFullYear(), now.getMonth() + offset, day);
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
}

async function createRule(nextOccurrence: string, overrides = {}): Promise<number> {
  const res = await api().post('/api/recurring').send({ ...rule, ...overrides });
  expect(res.status).toBe(201);
  await pool.query('UPDATE recurring_rules SET next_occurrence = $1 WHERE id = $2', [nextOccurrence, res.body.id]);
  return res.body.id;
}

async function nextOccurrence(id: number): Promise<string> {
  const { rows } = await pool.query('SELECT next_occurrence::text AS next FROM recurring_rules WHERE id = $1', [id]);
  return rows[0].next;
}

describe('Balance with recurring rules due', () => {
  it('includes due charges even when the balance is requested first', async () => {
    await createRule(monthDay(0, 1));
    expect((await api().get('/api/balance')).body.balanceCents).toBe(500);
  });

  it('agrees with the transactions when everything loads at once', async () => {
    for (let i = 0; i < 3; i++) await createRule(monthDay(-1, 1));
    // More requests than the pool has connections, to catch deadlocks
    const responses = await Promise.all(
      Array.from({ length: 8 }).flatMap(() => [
        api().get('/api/transactions'),
        api().get('/api/balance'),
        api().get('/api/recurring'),
      ])
    );
    for (let i = 0; i < responses.length; i += 3) {
      expect(responses[i].body).toHaveLength(6);
      expect(responses[i + 1].body.balanceCents).toBe(3000);
      for (const r of responses[i + 2].body) expect(r.next_occurrence.slice(0, 10)).toBe(monthDay(1, 1));
    }
  });
});

describe('One charge per month', () => {
  it('changing the day after this month was charged moves next month\'s charge', async () => {
    const id = await createRule(monthDay(1, 1));
    await api().put(`/api/recurring/${id}`).send({ ...rule, dayOfMonth: 28 });
    expect(await nextOccurrence(id)).toBe(monthDay(1, 28));
  });

  it('changing the day before this month was charged still charges this month', async () => {
    const id = await createRule(monthDay(0, 28), { dayOfMonth: 28 });
    await api().put(`/api/recurring/${id}`).send({ ...rule, dayOfMonth: 1 });
    expect(await nextOccurrence(id)).toBe(monthDay(0, 1));
  });

  it('never schedules a charge before the start date', async () => {
    const id = await createRule(monthDay(2, 20), { dayOfMonth: 20, startDate: monthDay(2, 15) });
    await api().put(`/api/recurring/${id}`).send({ ...rule, dayOfMonth: 10, startDate: monthDay(2, 15) });
    expect(await nextOccurrence(id)).toBe(monthDay(3, 10));
  });

  it('resuming on the day it was charged does not charge again', async () => {
    const day = new Date().getDate();
    const id = await createRule(monthDay(1, 1), { dayOfMonth: day });
    await api().put(`/api/recurring/${id}/deactivate`);
    await api().put(`/api/recurring/${id}/activate`);
    expect((await nextOccurrence(id)).slice(0, 7)).toBe(monthDay(1, 1).slice(0, 7));
  });

  it('resuming after a long pause skips the paused months', async () => {
    const id = await createRule(monthDay(-3, 1));
    await api().put(`/api/recurring/${id}/deactivate`);
    await api().put(`/api/recurring/${id}/activate`);
    expect((await nextOccurrence(id)) >= monthDay(0, new Date().getDate())).toBe(true);
  });

  it('resuming a rule that has not started waits for the start date', async () => {
    const id = await createRule(monthDay(2, 1), { startDate: monthDay(2, 1) });
    await api().put(`/api/recurring/${id}/deactivate`);
    await api().put(`/api/recurring/${id}/activate`);
    expect(await nextOccurrence(id)).toBe(monthDay(2, 1));
  });
});

describe('Odd cents', () => {
  it('alternates the extra cent across months that are caught up together', async () => {
    await createRule(monthDay(-3, 1), { amount: 10.01 });
    const res = await api().get('/api/transactions');
    const extra = res.body.map((t: { split_extra_to: string }) => t.split_extra_to).sort();
    expect(extra).toEqual(['user1', 'user1', 'user2', 'user2']);
  });

  it('offsets are checked against shares that add up to the total', () => {
    // $10.01 splits as 5.01 / 5.00 before the offset
    expect(validateOffsets(1001, 500, -500)).toBeNull();
    expect(validateOffsets(1001, 501, -501)).toMatch(/Invalid offset/);
    expect(validateOffsets(1001, -501, 501)).toBeNull();
  });
});
