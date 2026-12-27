/**
 * The database stores offsets as a signed, zero-sum pair (+500 / -500), while
 * the form has one "+$" box per user and nets them on save. Only the positive
 * side goes back into a box; filling both would count the offset twice.
 */
export function offsetsToInputs(user1Cents: number, user2Cents: number): { user1: string; user2: string } {
  return {
    user1: user1Cents > 0 ? (user1Cents / 100).toFixed(2) : '',
    user2: user2Cents > 0 ? (user2Cents / 100).toFixed(2) : '',
  };
}

/** Nets the two "+$" boxes into the signed, zero-sum pair the API expects. */
export function inputsToOffsets(user1Input: string, user2Input: string): { user1Cents: number; user2Cents: number } {
  const user1 = Math.round((parseFloat(user1Input) || 0) * 100);
  const user2 = Math.round((parseFloat(user2Input) || 0) * 100);
  return { user1Cents: user1 - user2, user2Cents: user2 - user1 };
}

/** What each user owes. As on the server, user1 takes the odd cent and user2 owes the rest. */
export function offsetShares(amountCents: number, offsetUser1Cents: number): { user1Cents: number; user2Cents: number } {
  const user1Cents = Math.round(amountCents / 2) + offsetUser1Cents;
  return { user1Cents, user2Cents: amountCents - user1Cents };
}
