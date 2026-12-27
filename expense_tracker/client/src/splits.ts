export interface Split {
  mode: 'percentage' | 'offset';
  user1Percent: number;
  /** What is typed in each person's "+$" box. */
  offsetUser1: string;
  offsetUser2: string;
}

/** The split fields that the API expects. */
export interface ApiSplit {
  splitMode: Split['mode'];
  splitUser1Percent?: number;
  splitOffsetUser1Cents?: number;
  splitOffsetUser2Cents?: number;
}

interface SavedSplit {
  split_mode: Split['mode'];
  split_user1_percent: number;
  split_offset_user1_cents: number;
  split_extra_to?: string | null;
}

interface Shares {
  user1Cents: number;
  user2Cents: number;
}

export const EVEN_SPLIT: Split = { mode: 'percentage', user1Percent: 50, offsetUser1: '', offsetUser2: '' };

function toCents(input: string): number {
  return Math.round((parseFloat(input) || 0) * 100);
}

/**
 * What each person owes. An offset is paid by that person alone, and the rest
 * is split evenly: +$5 on $20 is $5 plus half of $15.
 */
export function splitShares(amountCents: number, split: Split): Shares {
  const user1Cents = split.mode === 'percentage'
    ? Math.round((amountCents * split.user1Percent) / 100)
    : Math.round((amountCents + toCents(split.offsetUser1) - toCents(split.offsetUser2)) / 2);
  return { user1Cents, user2Cents: amountCents - user1Cents };
}

export function splitError(amountCents: number, split: Split): string {
  if (split.mode !== 'offset' || amountCents <= 0) return '';
  const user1 = toCents(split.offsetUser1);
  const user2 = toCents(split.offsetUser2);
  if (user1 < 0 || user2 < 0) return "Offsets can't be negative";
  return user1 + user2 > amountCents ? 'Offsets exceed the total amount' : '';
}

/**
 * What each person owes for a saved expense, as in the server's balance query.
 * A saved offset is how far each share is from half, which is not the amount
 * typed in: +$5 is stored as +250 / -250.
 */
export function savedShares(amountCents: number, saved: SavedSplit): Shares {
  let user1Cents: number;
  if (saved.split_mode === 'offset') {
    user1Cents = Math.round(amountCents / 2) + saved.split_offset_user1_cents;
  } else if (saved.split_extra_to) {
    // Odd-cent 50/50: split_extra_to decides who gets the extra penny
    user1Cents = Math.floor(amountCents / 2) + (saved.split_extra_to === 'user1' ? 1 : 0);
  } else {
    user1Cents = Math.round((amountCents * saved.split_user1_percent) / 100);
  }
  return { user1Cents, user2Cents: amountCents - user1Cents };
}

export function splitToApi(amountCents: number, split: Split): ApiSplit {
  if (split.mode === 'percentage') return { splitMode: split.mode, splitUser1Percent: split.user1Percent };
  const offset = splitShares(amountCents, split).user1Cents - Math.round(amountCents / 2);
  return { splitMode: split.mode, splitOffsetUser1Cents: offset, splitOffsetUser2Cents: 0 - offset };
}

/** Opens a saved split for editing. Saving it again without changes keeps the same shares. */
export function splitFromSaved(amountCents: number, saved: SavedSplit): Split {
  const split: Split = { ...EVEN_SPLIT, mode: saved.split_mode, user1Percent: saved.split_user1_percent };
  if (saved.split_mode !== 'offset') return split;
  const offset = saved.split_offset_user1_cents;
  // With an odd total, doubling can come to a cent more than the total itself
  const input = (Math.min(Math.abs(offset) * 2, amountCents) / 100).toFixed(2);
  return { ...split, offsetUser1: offset > 0 ? input : '', offsetUser2: offset < 0 ? input : '' };
}
