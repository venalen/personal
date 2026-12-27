import { describe, it, expect } from 'vitest';
import request from 'supertest';
import app from '../app';
import pool from '../db';
import { api } from './client';

const HEADER = 'Transaction Date,Post Date,Description,Category,Type,Amount,Memo\n';
const row = (day: number, description: string, amount: string) =>
  `03/0${day}/2026,03/0${day}/2026,${description},Food & Drink,Sale,${amount},\n`;
const CAFE = row(1, 'CAFE 0042', '-4.51');
const GROCER = row(2, 'GROCER', '-60.00');

type Draft = Record<string, any>;

async function upload(csv: string, user = 'user1') {
  return api().post('/api/imports').send({ user, csv: HEADER + csv });
}
async function drafts(user = 'user1'): Promise<Draft[]> {
  return (await api().get(`/api/imports/drafts?user=${user}`)).body;
}
const add = (lines: object[], user = 'user1') => api().post('/api/imports/drafts/add').send({ user, lines });
const skip = (ids: number[], user = 'user1') => api().post('/api/imports/drafts/skip').send({ user, ids });
const toLine = (d: Draft) => ({ id: d.id, description: d.description, splitUser1Percent: d.splitUser1Percent });
const sheet = async () => (await api().get('/api/transactions')).body;

describe('Bank imports', () => {
  it('requires a session', async () => {
    expect((await request(app).post('/api/imports').send({})).status).toBe(401);
    expect((await request(app).get('/api/imports/drafts?user=user1')).status).toBe(401);
  });

  it('puts lines in the importer\'s drafts without touching the sheet or balance', async () => {
    const res = await upload(CAFE + GROCER);
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ imported: 2, alreadyImportedIds: [], account: 'Chase card' });
    expect(await drafts()).toMatchObject([
      { description: 'Grocer', amountCents: 6000, date: '2026-03-02', splitUser1Percent: 50, suggested: false },
      { description: 'Cafe', amountCents: 451, date: '2026-03-01', rawDescription: 'CAFE 0042' },
    ]);
    expect(await drafts('user2')).toEqual([]);
    expect(await sheet()).toEqual([]);
    expect((await api().get('/api/balance')).body.balanceCents).toBe(0);
  });

  it('accepts a file bigger than the usual request limit, but not without a session', async () => {
    const big = Array.from({ length: 4000 }, (_, i) => row(1, `SHOP NUMBER ${i} ${'X'.repeat(20)}`, '-1.00')).join('');
    expect(big.length).toBeGreaterThan(100 * 1024);
    expect((await upload(big)).body.imported).toBe(4000);
    const tooBig = await upload('X'.repeat(3 * 1024 * 1024));
    expect(tooBig.status).toBe(413);
    expect(tooBig.body.error).toMatch(/too large/);
  });

  describe('Repeat protection', () => {
    it('only brings in new lines from an overlapping export', async () => {
      await upload(CAFE);
      expect((await upload(CAFE + GROCER)).body).toMatchObject({ imported: 1, alreadyImportedIds: [expect.any(Number)] });
      expect(await drafts()).toHaveLength(2);
    });

    it('keeps each person\'s lines, and each kind of account, apart', async () => {
      await upload(CAFE);
      expect((await upload(CAFE, 'user2')).body.imported).toBe(1);
      const checking = 'Date,Description,Amount,Running Bal.\n03/01/2026,CAFE 0042,-4.51,1.00\n';
      const res = await api().post('/api/imports').send({ user: 'user1', csv: checking });
      expect(res.body).toMatchObject({ imported: 1, account: 'Bank of America checking' });
      expect((await drafts()).map((d) => d.account).sort()).toEqual(['Bank of America checking', 'Chase card']);
    });

    it('still recognises lines that were added, skipped or deleted from the sheet', async () => {
      await upload(CAFE + GROCER);
      const [grocer, cafe] = await drafts();
      expect((await add([toLine(grocer)])).status).toBe(204);
      expect((await skip([cafe.id])).status).toBe(204);
      const [expense] = await sheet();
      await api().delete(`/api/transactions/${expense.id}`);
      expect((await upload(CAFE + GROCER)).body).toMatchObject({ imported: 0, alreadyImportedIds: [expect.any(Number), expect.any(Number)] });
    });

    it('keeps identical purchases, and picks up one more in a later export', async () => {
      expect((await upload(CAFE + CAFE)).body.imported).toBe(2);
      expect((await upload(CAFE + CAFE + CAFE)).body).toMatchObject({ imported: 1, alreadyImportedIds: [expect.any(Number), expect.any(Number)] });
    });

    it('imports each line once when the same file is uploaded twice at the same time', async () => {
      const results = await Promise.all([upload(GROCER), upload(GROCER)]);
      expect(results.map((r) => r.body.imported).sort()).toEqual([0, 1]);
    });

  });

  describe('Possible duplicates', () => {
    const expense = { description: 'Coffee', amount: 4.51, date: '2026-02-27', paidBy: 'user1' };

    it('flags a matching expense typed in by hand', async () => {
      await api().post('/api/transactions').send(expense);
      await upload(CAFE + GROCER);
      const [grocer, cafe] = await drafts();
      expect(cafe.duplicate).toEqual({ type: 'expense', description: 'Coffee', date: '2026-02-27' });
      expect(grocer.duplicate).toBeNull();
    });

    it('does not flag one more than 4 days away', async () => {
      await api().post('/api/transactions').send({ ...expense, date: '2026-02-24' });
      await upload(CAFE);
      expect((await drafts())[0].duplicate).toBeNull();
    });

    it('does not flag a second purchase from the same account, but does one the other person imports', async () => {
      await upload(CAFE + CAFE);
      const [first] = await drafts();
      await add([toLine(first)]);
      expect((await drafts())[0].duplicate).toBeNull();
      await upload(CAFE, 'user2');
      expect((await drafts('user2'))[0].duplicate).toMatchObject({ type: 'expense', description: 'Cafe' });
    });

    it('flags a payment already recorded between the two people', async () => {
      await api().post('/api/payments').send({ amount: 60, date: '2026-03-02', paidBy: 'user1', paidTo: 'user2' });
      await upload(GROCER);
      expect((await drafts())[0].duplicate).toMatchObject({ type: 'payment', date: '2026-03-02' });
    });

    it('flags a recurring charge that is only now due', async () => {
      await api().post('/api/recurring').send({ description: 'Rent', amount: 60, paidBy: 'user1', dayOfMonth: 2, startDate: '2026-03-01', endDate: '2026-03-31' });
      await upload(GROCER);
      expect((await drafts())[0].duplicate).toMatchObject({ description: 'Rent' });
    });
  });

  describe('Adding and skipping', () => {
    it('adds the edited line as paid by the importer, with the bank\'s amount and date, and counts it in the balance', async () => {
      await upload(GROCER);
      const [draft] = await drafts();
      const res = await add([{ id: draft.id, description: 'Food', notes: 'Party', paidBy: 'user2', splitUser1Percent: 25, amount: 1, date: '2020-01-01' }]);
      expect(res.status).toBe(204);
      const [expense] = await sheet();
      expect(expense).toMatchObject({ description: 'Food', notes: 'Party', amount_cents: 6000, split_user1_percent: 25, paid_by: 'user1' });
      expect(expense.date).toContain('2026-03-02');
      expect((await api().get('/api/balance')).body.balanceCents).toBe(4500);
      expect(await drafts()).toEqual([]);
    });

    it('adds a line split by offset, and rejects one that exceeds the amount', async () => {
      await upload(GROCER);
      const [draft] = await drafts();
      const offset = (cents: number) => ({ id: draft.id, description: 'Food', splitMode: 'offset', splitOffsetUser1Cents: cents, splitOffsetUser2Cents: -cents });
      expect((await add([offset(3001)])).status).toBe(400);
      expect(await sheet()).toEqual([]);
      expect((await add([offset(1000)])).status).toBe(204);
      expect((await sheet())[0]).toMatchObject({ split_mode: 'offset', split_offset_user1_cents: 1000, split_offset_user2_cents: -1000 });
      // user1 paid $60 and user2 owes $20
      expect((await api().get('/api/balance')).body.balanceCents).toBe(2000);
    });

    it('alternates the odd cent within one batch', async () => {
      await upload(CAFE + CAFE);
      await add((await drafts()).map(toLine));
      expect((await sheet()).map((t: Draft) => t.split_extra_to).sort()).toEqual(['user1', 'user2']);
    });

    it('lets whoever has taken fewer odd cents catch up within one batch', async () => {
      const typed = { description: 'Typed in', amount: 1.01, paidBy: 'user1', date: '2026-01-01', splitUser1Percent: 50 };
      const ids = [];
      for (let i = 0; i < 6; i++) ids.push((await api().post('/api/transactions').send(typed)).body.id);
      // user1 took the 1st, 3rd and 5th, so deleting those leaves user2 three ahead
      for (const id of [ids[0], ids[2], ids[4]]) await api().delete(`/api/transactions/${id}`);
      await upload(CAFE.repeat(4));
      await add((await drafts()).map(toLine));
      const added = (await sheet()).filter((t: Draft) => t.description === 'Cafe');
      expect(added.map((t: Draft) => t.split_extra_to).sort()).toEqual(['user1', 'user1', 'user1', 'user1']);
    });

    it('links each line in a batch to its own expense, whatever order they are sent in', async () => {
      await upload(Array.from({ length: 9 }, (_, i) => row(i + 1, `SHOP ${'ABCDEFGHI'[i]}`, `-${i + 1}.00`)).join(''));
      const sent = (await drafts()).sort((a, b) => (a.amountCents * 4) % 900 - (b.amountCents * 4) % 900);
      expect((await add(sent.map((d) => ({ ...toLine(d), notes: d.rawDescription })))).status).toBe(204);
      const { rows } = await pool.query(
        `SELECT l.raw_description, l.amount_cents, t.notes, t.amount_cents AS expense_cents
         FROM import_lines l JOIN transactions t ON t.id = l.transaction_id`
      );
      expect(rows).toHaveLength(9);
      for (const line of rows) {
        expect([line.notes, line.expense_cents]).toEqual([line.raw_description, line.amount_cents]);
      }
    });

    it('adds nothing when one line is invalid, a refund, or someone else\'s', async () => {
      await upload(CAFE + GROCER + row(3, 'REFUND', '9.00'));
      const [refund, grocer, cafe] = await drafts();
      expect(refund.canAdd).toBe(false);
      expect((await add([toLine(cafe), { ...toLine(grocer), description: ' ' }])).status).toBe(400);
      expect((await add([toLine(cafe), toLine(refund)])).status).toBe(400);
      expect((await add([toLine(cafe)], 'user2')).status).toBe(409);
      expect((await add([toLine(cafe), toLine(cafe)])).status).toBe(400);
      expect(await sheet()).toEqual([]);
      expect(await drafts()).toHaveLength(3);
    });

    it('adds a line once when submitted twice at the same time', async () => {
      await upload(CAFE);
      const [draft] = await drafts();
      const results = await Promise.all([add([toLine(draft)]), add([toLine(draft)])]);
      expect(results.map((r) => r.status).sort()).toEqual([204, 409]);
      expect(await sheet()).toHaveLength(1);
    });

    it('brings back skipped lines and lines whose expense was deleted', async () => {
      await upload(CAFE + GROCER);
      const [grocer, cafe] = await drafts();
      await add([toLine(grocer)]);
      await skip([cafe.id]);
      const listed = async () => (await api().get('/api/imports/skipped?user=user1')).body.map((l: Draft) => l.id);
      expect(await listed()).toEqual([cafe.id]);
      await api().delete(`/api/transactions/${(await sheet())[0].id}`);
      expect(await listed()).toEqual([grocer.id, cafe.id]);
      const res = await api().post('/api/imports/skipped/restore').send({ user: 'user1', ids: [grocer.id, cafe.id] });
      expect(res.status).toBe(204);
      expect(await drafts()).toHaveLength(2);
    });
  });

  it('says what became of each line that was already imported', async () => {
    const csv = [CAFE, GROCER, row(3, 'BAKERY', '-3.00'), row(4, 'DELI', '-8.00'), row(5, 'FLORIST', '-9.00')].join('');
    await upload(csv);
    const [florist, deli, bakery, grocer, cafe] = await drafts();
    await add([toLine(cafe), toLine(grocer)]);
    await api().delete(`/api/transactions/${(await sheet()).find((t: Draft) => t.description === 'Grocer').id}`);
    await skip([bakery.id, deli.id]);
    await api().post('/api/imports/skipped/delete').send({ user: 'user1', ids: [deli.id] });

    const { alreadyImportedIds: ids, imported } = (await upload(csv)).body;
    expect(imported).toBe(0);
    const res = await api().post('/api/imports/lines').send({ user: 'user1', ids });
    expect(res.body.map((l: Draft) => [l.id, l.state])).toEqual([
      [florist.id, 'draft'], [deli.id, 'deleted'], [bakery.id, 'skipped'], [grocer.id, 'expense-deleted'], [cafe.id, 'added'],
    ]);
    expect((await api().post('/api/imports/lines').send({ user: 'user2', ids })).body).toEqual([]);
  });

  it('hides deleted lines without importing them again, and can bring them back', async () => {
    const remove = (ids: number[], user = 'user1') => api().post('/api/imports/skipped/delete').send({ user, ids });
    const listed = async () => (await api().get('/api/imports/skipped?user=user1')).body;
    await upload(CAFE + GROCER);
    const [grocer, cafe] = await drafts();
    await skip([cafe.id]);
    expect((await remove([cafe.id], 'user2')).status).toBe(409);
    expect((await remove([cafe.id, grocer.id])).status).toBe(409); // Grocer is still a draft
    expect(await listed()).toHaveLength(1);

    expect((await remove([cafe.id])).status).toBe(204);
    expect(await listed()).toEqual([]);
    expect((await upload(CAFE)).body).toMatchObject({ imported: 0, alreadyImportedIds: [cafe.id] });

    expect((await api().post('/api/imports/skipped/restore').send({ user: 'user1', ids: [cafe.id] })).status).toBe(204);
    expect(await drafts()).toHaveLength(2);
  });

  it('can\'t delete or move a line that is on the sheet', async () => {
    await upload(CAFE);
    const [cafe] = await drafts();
    await add([toLine(cafe)]);
    for (const action of ['delete', 'restore']) {
      expect((await api().post(`/api/imports/skipped/${action}`).send({ user: 'user1', ids: [cafe.id] })).status).toBe(409);
    }
    expect(await sheet()).toHaveLength(1);
  });

  it('suggests the last choice for the same merchant', async () => {
    await upload(CAFE + GROCER);
    const [grocer, cafe] = await drafts();
    await add([{ id: cafe.id, description: 'Our cafe', splitUser1Percent: 30 }]);
    await skip([grocer.id]);
    await upload(row(8, 'CAFE 0099', '-7.00') + row(9, 'GROCER', '-8.00'));
    const [newGrocer, newCafe] = await drafts();
    expect(newCafe).toMatchObject({ suggested: true, description: 'Our cafe', splitUser1Percent: 30 });
    expect(newGrocer).toMatchObject({ suggested: false, description: 'Grocer' });
  });

  it('undoes an import so the file can be imported by the right person', async () => {
    const { importId } = (await upload(CAFE + GROCER)).body;
    expect((await api().delete(`/api/imports/${importId}?user=user2`)).status).toBe(404);
    expect((await api().delete(`/api/imports/${importId}?user=user1`)).status).toBe(204);
    expect(await drafts()).toEqual([]);
    expect((await upload(CAFE + GROCER)).body.imported).toBe(2);
  });

  it('undo keeps lines that were already added', async () => {
    const { importId } = (await upload(CAFE + GROCER)).body;
    await add([toLine((await drafts())[0])]);
    await api().delete(`/api/imports/${importId}?user=user1`);
    expect(await sheet()).toHaveLength(1);
    expect((await upload(CAFE + GROCER)).body).toMatchObject({ imported: 1, alreadyImportedIds: [expect.any(Number)] });
  });
});
