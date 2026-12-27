import { describe, it, expect, vi } from 'vitest';
import { api } from './client';
import pool from '../db';

const transaction = { description: 'Lunch', amount: 10, date: '2026-01-15', paidBy: 'user1' };
const payment = { amount: 10, date: '2026-01-15', paidBy: 'user1', paidTo: 'user2' };
const recurring = { description: 'Rent', amount: 10, paidBy: 'user1', dayOfMonth: 1, startDate: '2026-01-01' };

const badAmounts = [undefined, null, '10', -50, 0, 0.001, 1e12];
const badDates = [undefined, '', 'yesterday', '2026-02-30', '2026-13-01', '2026-1-5', '0000-01-01'];

const badTransactions = [
  ...badAmounts.map((amount) => ({ amount })),
  ...badDates.map((date) => ({ date })),
  { description: undefined },
  { description: '   ' },
  { description: 5 },
  { description: 'a\0b' },
  { notes: {} },
  { paidBy: 'user3' },
  { splitMode: 'thirds' },
  { splitUser1Percent: 500 },
  { splitUser1Percent: -1 },
  { splitUser1Percent: 33.3 },
  { splitMode: 'offset', splitOffsetUser1Cents: 0.5, splitOffsetUser2Cents: -0.5 },
];
const badPayments = [
  ...badAmounts.map((amount) => ({ amount })),
  ...badDates.map((date) => ({ date })),
];
const badRules = [
  { amount: '10' },
  { dayOfMonth: 1.5 },
  { startDate: '2026-02-30' },
  { endDate: 'never' },
  { endDate: '2025-12-31' },
];

describe('Input validation', () => {
  it.each(badTransactions)('transactions reject %j', async (bad) => {
    const created = await api().post('/api/transactions').send(transaction);
    for (const res of [
      await api().post('/api/transactions').send({ ...transaction, ...bad }),
      await api().put(`/api/transactions/${created.body.id}`).send({ ...transaction, ...bad }),
    ]) {
      expect(res.status).toBe(400);
      expect(res.body.error).toEqual(expect.any(String));
    }
    const { rows } = await pool.query('SELECT description, amount_cents FROM transactions');
    expect(rows).toEqual([{ description: 'Lunch', amount_cents: 1000 }]);
  });

  it.each(badPayments)('payments reject %j', async (bad) => {
    const created = await api().post('/api/payments').send(payment);
    expect((await api().post('/api/payments').send({ ...payment, ...bad })).status).toBe(400);
    expect((await api().put(`/api/payments/${created.body.id}`).send({ ...payment, ...bad })).status).toBe(400);
  });

  it('payments reject paying yourself', async () => {
    expect((await api().post('/api/payments').send({ ...payment, paidTo: 'user1' })).status).toBe(400);
  });

  it.each(badRules)('recurring rules reject %j', async (bad) => {
    const created = await api().post('/api/recurring').send(recurring);
    expect((await api().post('/api/recurring').send({ ...recurring, ...bad })).status).toBe(400);
    expect((await api().put(`/api/recurring/${created.body.id}`).send({ ...recurring, ...bad })).status).toBe(400);
  });

  it.each(['abc', '0', '-1', '1.5', '99999999999'])('id %s is a 404', async (id) => {
    expect((await api().delete(`/api/transactions/${id}`)).status).toBe(404);
    expect((await api().delete(`/api/payments/${id}`)).status).toBe(404);
    expect((await api().put(`/api/recurring/${id}/activate`)).status).toBe(404);
  });
});

describe('Error handling', () => {
  it('answers malformed JSON and non-object bodies with a 400', async () => {
    const malformed = await api().post('/api/transactions').set('Content-Type', 'application/json').send('{"a":');
    expect(malformed.status).toBe(400);
    expect(malformed.body).toEqual({ error: 'Invalid request' });
    expect((await api().post('/api/transactions').send([])).status).toBe(400);
  });

  it('answers unknown API routes with a JSON 404', async () => {
    const res = await api().get('/api/nope');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'Not found' });
  });

  it('answers database failures with a generic 500 and keeps serving', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const query = vi.spyOn(pool, 'query').mockImplementationOnce(() => Promise.reject(new Error('secret detail')));
    const res = await api().get('/api/payments');
    expect(res.status).toBe(500);
    expect(JSON.stringify(res.body)).not.toContain('secret detail');
    query.mockRestore();
    log.mockRestore();
    expect((await api().get('/api/payments')).status).toBe(200);
  });
});
