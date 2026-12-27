import { Pool, PoolClient } from 'pg';
import type { TransactionFields } from './validation';

/**
 * Validates that offset splits are zero-sum and don't produce negative shares.
 * Returns an error string if invalid, null if valid.
 */
export function validateOffsets(
  amountCents: number,
  splitOffsetUser1Cents: number,
  splitOffsetUser2Cents: number
): string | null {
  if (splitOffsetUser1Cents + splitOffsetUser2Cents !== 0) {
    return 'Invalid offset: offsets must sum to zero';
  }
  // As in the balance query: user1 takes the odd cent and user2 owes the rest
  const u1Share = Math.round(amountCents / 2) + splitOffsetUser1Cents;
  const u2Share = amountCents - u1Share;
  if (u1Share < 0 || u2Share < 0) {
    return 'Invalid offset: shares exceed total or are negative';
  }
  return null;
}

type ExtraCounts = { user1: number; user2: number };

/**
 * How many odd cents each user has taken so far, across all transactions.
 * Inside a database transaction, pass its client so uncommitted rows are counted.
 */
async function countExtras(db: Pool | PoolClient, excludeId?: number): Promise<ExtraCounts> {
  const query = excludeId
    ? "SELECT split_extra_to, COUNT(*) as cnt FROM transactions WHERE split_extra_to IS NOT NULL AND id != $1 GROUP BY split_extra_to"
    : "SELECT split_extra_to, COUNT(*) as cnt FROM transactions WHERE split_extra_to IS NOT NULL GROUP BY split_extra_to";
  const { rows } = await db.query(query, excludeId ? [excludeId] : []);
  const counts: ExtraCounts = { user1: 0, user2: 0 };
  for (const row of rows) {
    counts[row.split_extra_to as keyof ExtraCounts] = parseInt(row.cnt);
  }
  return counts;
}

/** The next odd cent goes to whoever has taken fewer. */
function nextExtraTo(counts: ExtraCounts): keyof ExtraCounts {
  return counts.user1 <= counts.user2 ? 'user1' : 'user2';
}

/**
 * Converts offset mode splits to a display percentage.
 */
export function computeFinalPercent(
  amountCents: number,
  splitMode: string,
  splitUser1Percent: number,
  splitOffsetUser1Cents: number
): number {
  if (splitMode === 'offset') {
    const user1Share = Math.round(amountCents / 2) + splitOffsetUser1Cents;
    return Math.round((user1Share / amountCents) * 100);
  }
  return splitUser1Percent;
}

/** Only an even split of an odd amount leaves a cent over. */
function needsExtraTo(amountCents: number, splitMode: string, percent: number): boolean {
  return splitMode === 'percentage' && percent === 50 && amountCents % 2 !== 0;
}

/**
 * Determines split_extra_to for a transaction if applicable.
 * Returns null if penny distribution is not needed.
 */
export async function computeSplitExtraToIfNeeded(
  db: Pool | PoolClient,
  amountCents: number,
  splitMode: string,
  finalPercent: number,
  excludeId?: number
): Promise<string | null> {
  if (needsExtraTo(amountCents, splitMode, finalPercent)) {
    return nextExtraTo(await countExtras(db, excludeId));
  }
  return null;
}

/** Adds an expense, working out who takes the odd cent. Returns the new row. */
export async function insertTransaction(db: Pool | PoolClient, t: TransactionFields) {
  const [row] = await insertTransactions(db, [t]);
  return row;
}

/**
 * Adds any number of expenses with at most two queries, however many there are.
 * Returns the new rows in the order given.
 */
export async function insertTransactions(db: Pool | PoolClient, transactions: TransactionFields[]) {
  let counts: ExtraCounts | null = null;
  const rows = [];
  for (const t of transactions) {
    const percent = computeFinalPercent(t.amountCents, t.splitMode, t.splitUser1Percent, t.splitOffsetUser1Cents);
    let extraTo: keyof ExtraCounts | null = null;
    if (needsExtraTo(t.amountCents, t.splitMode, percent)) {
      counts ??= await countExtras(db);
      extraTo = nextExtraTo(counts);
      counts[extraTo]++;
    }
    rows.push({ ...t, percent, extraTo });
  }
  const { rows: created } = await db.query(
    // Ids are handed out in the sorted order, so sorting by id matches rows to what was passed in
    `INSERT INTO transactions (description, notes, amount_cents, paid_by, split_extra_to, split_user1_percent, split_mode, split_offset_user1_cents, split_offset_user2_cents, date)
     SELECT description, notes, amount_cents, paid_by, extra_to, percent, split_mode, offset1, offset2, date
     FROM unnest($1::text[], $2::text[], $3::int[], $4::text[], $5::text[], $6::int[], $7::text[], $8::int[], $9::int[], $10::date[])
       WITH ORDINALITY AS t(description, notes, amount_cents, paid_by, extra_to, percent, split_mode, offset1, offset2, date, position)
     ORDER BY position
     RETURNING *`,
    [
      rows.map((r) => r.description),
      rows.map((r) => r.notes),
      rows.map((r) => r.amountCents),
      rows.map((r) => r.paidBy),
      rows.map((r) => r.extraTo),
      rows.map((r) => r.percent),
      rows.map((r) => r.splitMode),
      rows.map((r) => r.splitOffsetUser1Cents),
      rows.map((r) => r.splitOffsetUser2Cents),
      rows.map((r) => r.date),
    ]
  );
  return created.sort((a, b) => a.id - b.id);
}
