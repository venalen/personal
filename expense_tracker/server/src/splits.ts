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

/**
 * Computes which user gets the extra penny for 50/50 splits on odd-cent amounts.
 * Alternates based on existing distribution across all transactions.
 * Inside a database transaction, pass its client so uncommitted rows are counted.
 */
export async function computeSplitExtraTo(
  db: Pool | PoolClient,
  excludeId?: number
): Promise<string> {
  const query = excludeId
    ? "SELECT split_extra_to, COUNT(*) as cnt FROM transactions WHERE split_extra_to IS NOT NULL AND id != $1 GROUP BY split_extra_to"
    : "SELECT split_extra_to, COUNT(*) as cnt FROM transactions WHERE split_extra_to IS NOT NULL GROUP BY split_extra_to";
  const params = excludeId ? [excludeId] : [];
  const countResult = await db.query(query, params);
  const counts: Record<string, number> = { user1: 0, user2: 0 };
  for (const row of countResult.rows) {
    counts[row.split_extra_to] = parseInt(row.cnt);
  }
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
  if (splitMode === 'percentage' && finalPercent === 50 && amountCents % 2 !== 0) {
    return computeSplitExtraTo(db, excludeId);
  }
  return null;
}

/** Adds an expense, working out who takes the odd cent. Returns the new row. */
export async function insertTransaction(db: Pool | PoolClient, t: TransactionFields) {
  const percent = computeFinalPercent(t.amountCents, t.splitMode, t.splitUser1Percent, t.splitOffsetUser1Cents);
  const extraTo = await computeSplitExtraToIfNeeded(db, t.amountCents, t.splitMode, percent);
  const { rows } = await db.query(
    `INSERT INTO transactions (description, notes, amount_cents, paid_by, split_extra_to, split_user1_percent, split_mode, split_offset_user1_cents, split_offset_user2_cents, date)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
     RETURNING *`,
    [t.description, t.notes, t.amountCents, t.paidBy, extraTo, percent, t.splitMode, t.splitOffsetUser1Cents, t.splitOffsetUser2Cents, t.date]
  );
  return rows[0];
}
