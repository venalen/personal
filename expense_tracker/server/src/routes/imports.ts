import { Router, Request, Response } from 'express';
import { PoolClient } from 'pg';
import pool from '../db';
import { asyncHandler, HttpError } from '../errors';
import { formatLabel, readBankCsv } from '../bankCsv';
import { looksLikeTransfer, merchantKey, readableName } from '../merchants';
import { generateDueRecurring } from '../recurring';
import { insertTransactions } from '../splits';
import { parseImport, parseLineIds, parseLinesToAdd, parseTransaction, parseUser, validateId } from '../validation';

const router = Router();
router.param('id', validateId);

async function inTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

/** Fails unless every line was found, for example because another tab already handled one. */
function requireAll(found: number, requested: number) {
  if (found !== requested) throw new HttpError(409, 'Some of these lines have already been handled. Reload to see the latest.');
}

router.post('/', asyncHandler(async (req: Request, res: Response) => {
  const { user, csv } = parseImport(req.body);
  const { format, label, lines, pending } = readBankCsv(csv);
  if (lines.length === 0) throw new HttpError(400, 'This file has no posted transactions to import');

  const result = await inTransaction(async (client) => {
    // Two uploads of the same kind by the same person take turns
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`import ${user} ${format}`]);
    const created = await client.query('INSERT INTO bank_imports (imported_by) VALUES ($1) RETURNING id', [user]);
    const importId = created.rows[0].id;
    const inserted = await client.query(
      `INSERT INTO import_lines
         (import_id, format, imported_by, date, amount_cents, raw_description, merchant_key, fingerprint, occurrence)
       SELECT $1, $2, $3, l.*
       FROM unnest($4::date[], $5::int[], $6::text[], $7::text[], $8::text[], $9::int[]) AS l
       ON CONFLICT (imported_by, format, fingerprint, occurrence) DO NOTHING`,
      [
        importId,
        format,
        user,
        lines.map((l) => l.date),
        lines.map((l) => l.amountCents),
        lines.map((l) => l.description),
        lines.map((l) => merchantKey(l.description)),
        lines.map((l) => l.fingerprint),
        lines.map((l) => l.occurrence),
      ]
    );
    const repeats = await client.query(
      `SELECT l.id FROM import_lines l
       JOIN unnest($1::text[], $2::int[]) AS f(fingerprint, occurrence) USING (fingerprint, occurrence)
       WHERE l.imported_by = $3 AND l.format = $4 AND l.import_id <> $5`,
      [lines.map((l) => l.fingerprint), lines.map((l) => l.occurrence), user, format, importId]
    );
    return {
      importId,
      account: label,
      imported: inserted.rowCount ?? 0,
      alreadyImportedIds: repeats.rows.map((row) => row.id),
      pending,
    };
  });
  res.status(201).json(result);
}));

/** Undoes an import, for example under the wrong person. Lines already added or skipped stay. */
router.delete('/:id', asyncHandler(async (req: Request, res: Response) => {
  const user = parseUser(req.query.user);
  const found = await pool.query('SELECT id FROM bank_imports WHERE id = $1 AND imported_by = $2', [req.params.id, user]);
  if (found.rows.length === 0) throw new HttpError(404, 'Import not found');
  await pool.query("DELETE FROM import_lines WHERE import_id = $1 AND status = 'draft'", [req.params.id]);
  res.status(204).end();
}));

router.get('/drafts', asyncHandler(async (req: Request, res: Response) => {
  const user = parseUser(req.query.user);
  // A recurring charge that is due should be found as a possible duplicate
  await generateDueRecurring(pool);
  const { rows } = await pool.query(
    `SELECT l.id, to_char(l.date, 'YYYY-MM-DD') AS date, l.amount_cents, l.raw_description, l.format,
            expense.description AS expense_description, expense.date AS expense_date,
            payment.date AS payment_date,
            earlier.description AS earlier_description, earlier.split_mode, earlier.split_user1_percent
     FROM import_lines l
     -- Two lines from one account are two purchases, so only look at expenses from elsewhere
     LEFT JOIN LATERAL (
       SELECT t.description, to_char(t.date, 'YYYY-MM-DD') AS date
       FROM transactions t
       WHERE t.amount_cents = l.amount_cents
         AND t.date BETWEEN l.date - 4 AND l.date + 4
         AND NOT EXISTS (
           SELECT 1 FROM import_lines o
           WHERE o.transaction_id = t.id AND o.imported_by = l.imported_by AND o.format = l.format
         )
       ORDER BY ABS(t.date - l.date), t.id
       LIMIT 1
     ) expense ON true
     LEFT JOIN LATERAL (
       SELECT to_char(p.date, 'YYYY-MM-DD') AS date
       FROM payments p
       WHERE p.amount_cents = l.amount_cents AND p.paid_by = l.imported_by
         AND p.date BETWEEN l.date - 4 AND l.date + 4
       ORDER BY ABS(p.date - l.date), p.id
       LIMIT 1
     ) payment ON true
     -- What this person last did with the same merchant. No description means they skipped it.
     LEFT JOIN LATERAL (
       SELECT t.description, t.split_mode, t.split_user1_percent
       FROM import_lines m
       LEFT JOIN transactions t ON t.id = m.transaction_id
       WHERE m.imported_by = l.imported_by AND m.merchant_key = l.merchant_key AND m.status <> 'draft'
       ORDER BY m.decided_at DESC, m.id DESC
       LIMIT 1
     ) earlier ON true
     WHERE l.imported_by = $1 AND l.status = 'draft'
     ORDER BY l.date DESC, l.id`,
    [user]
  );
  res.json(rows.map((row) => {
    const duplicate = row.expense_date
      ? { type: 'expense', description: row.expense_description, date: row.expense_date }
      : row.payment_date
        ? { type: 'payment', description: null, date: row.payment_date }
        : null;
    const remembered = row.earlier_description !== null;
    const canAdd = row.amount_cents > 0;
    return {
      id: row.id,
      date: row.date,
      amountCents: row.amount_cents,
      rawDescription: row.raw_description,
      account: formatLabel(row.format),
      canAdd,
      looksLikeTransfer: looksLikeTransfer(row.raw_description),
      duplicate,
      suggested: canAdd && remembered && !duplicate,
      description: remembered ? row.earlier_description : readableName(row.raw_description),
      // An offset is an amount for one expense, so it doesn't carry over
      splitUser1Percent: remembered && row.split_mode === 'percentage' ? row.split_user1_percent : 50,
    };
  }));
}));

router.post('/drafts/add', asyncHandler(async (req: Request, res: Response) => {
  const { user, ids, lines } = parseLinesToAdd(req.body);
  await inTransaction(async (client) => {
    const { rows } = await client.query(
      `SELECT id, to_char(date, 'YYYY-MM-DD') AS date, amount_cents FROM import_lines
       WHERE id = ANY($1) AND imported_by = $2 AND status = 'draft' ORDER BY id FOR UPDATE`,
      [ids, user]
    );
    requireAll(rows.length, ids.length);
    const drafts = new Map(rows.map((row) => [row.id, row]));

    const created = await insertTransactions(client, lines.map((line) => {
      const draft = drafts.get(line.id);
      if (draft.amount_cents <= 0) throw new HttpError(400, "Refunds and deposits can't be added as expenses yet");
      // The bank decides the amount and date, and the account belongs to whoever imported it
      return parseTransaction({
        ...line,
        paidBy: user,
        amount: draft.amount_cents / 100,
        date: draft.date,
      });
    }));
    await client.query(
      `UPDATE import_lines l SET status = 'added', transaction_id = a.transaction_id, decided_at = NOW()
       FROM unnest($1::int[], $2::int[]) AS a(line_id, transaction_id)
       WHERE l.id = a.line_id`,
      [ids, created.map((t) => t.id)]
    );
  });
  res.status(204).end();
}));

router.post('/drafts/skip', asyncHandler(async (req: Request, res: Response) => {
  const { user, ids } = parseLineIds(req.body);
  await inTransaction(async (client) => {
    const { rowCount } = await client.query(
      `UPDATE import_lines SET status = 'skipped', decided_at = NOW()
       WHERE id = ANY($1) AND imported_by = $2 AND status = 'draft'`,
      [ids, user]
    );
    requireAll(rowCount ?? 0, ids.length);
  });
  res.status(204).end();
}));

// What the skipped list shows: lines that were skipped, or whose expense has since been deleted
const IN_SKIPPED_LIST = "(status = 'skipped' OR (status = 'added' AND transaction_id IS NULL))";

/** Lines by date, newest first, each with what became of it. */
async function findLines(where: string, params: unknown[]) {
  const { rows } = await pool.query(
    `SELECT id, to_char(date, 'YYYY-MM-DD') AS date, amount_cents AS "amountCents",
            raw_description AS "rawDescription", format,
            CASE WHEN status = 'added' AND transaction_id IS NULL THEN 'expense-deleted' ELSE status END AS state
     FROM import_lines
     WHERE ${where}
     ORDER BY import_lines.date DESC, id`,
    params
  );
  return rows.map(({ format, ...line }) => ({ ...line, account: formatLabel(format) }));
}

router.get('/skipped', asyncHandler(async (req: Request, res: Response) => {
  res.json(await findLines(`imported_by = $1 AND ${IN_SKIPPED_LIST}`, [parseUser(req.query.user)]));
}));

/** Looks up lines by id. A POST because an export can have more of them than fit in a URL. */
router.post('/lines', asyncHandler(async (req: Request, res: Response) => {
  const { user, ids } = parseLineIds(req.body);
  res.json(await findLines('imported_by = $1 AND id = ANY($2)', [user, ids]));
}));

/** Hides lines from the skipped list. They are still recognised in later exports. */
router.post('/skipped/delete', asyncHandler(async (req: Request, res: Response) => {
  const { user, ids } = parseLineIds(req.body);
  await inTransaction(async (client) => {
    const { rowCount } = await client.query(
      `UPDATE import_lines SET status = 'deleted'
       WHERE id = ANY($1) AND imported_by = $2 AND ${IN_SKIPPED_LIST}`,
      [ids, user]
    );
    requireAll(rowCount ?? 0, ids.length);
  });
  res.status(204).end();
}));

router.post('/skipped/restore', asyncHandler(async (req: Request, res: Response) => {
  const { user, ids } = parseLineIds(req.body);
  await inTransaction(async (client) => {
    const { rowCount } = await client.query(
      `UPDATE import_lines SET status = 'draft', decided_at = NULL
       WHERE id = ANY($1) AND imported_by = $2 AND (status = 'deleted' OR ${IN_SKIPPED_LIST})`,
      [ids, user]
    );
    requireAll(rowCount ?? 0, ids.length);
  });
  res.status(204).end();
}));

export default router;
