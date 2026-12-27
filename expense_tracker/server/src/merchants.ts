// Payment processors that put their own name before the merchant's
const PROCESSOR = /^(sq|tst|sp|py|paypal|pp)\s*\*\s*/i;

/** The part of a bank description that stays the same between visits, without store or order numbers. */
function words(raw: string): string[] {
  return raw
    .replace(PROCESSOR, '')
    .split(/[\s*]+/)
    .filter((word) => /[a-z]/i.test(word) && !/\d/.test(word));
}

/** Groups lines from the same merchant, so that an earlier choice can be suggested again. */
export function merchantKey(raw: string): string {
  const key = words(raw).join(' ').toUpperCase();
  // Every check would otherwise count as one merchant
  return !key || key === 'CHECK' ? raw.toUpperCase() : key;
}

/** A readable starting point for the expense's name. */
export function readableName(raw: string): string {
  const name = words(raw).join(' ') || raw;
  // Leave names alone that the bank already wrote in mixed case
  if (/[a-z]/.test(name)) return name;
  return name.toLowerCase().replace(/(^|[\s\-/&.])([a-z])/g, (_match, before: string, letter: string) => before + letter.toUpperCase());
}

/** Card payments and transfers move money that is counted elsewhere. */
export function looksLikeTransfer(raw: string): boolean {
  return /credit (card|crd)\b|\bcrcardpmt\b|\bcard (payment|pymt|pmt)\b|payment to .*\bcard\b|\bonline (banking )?(transfer|payment)\b|\btransfer (to|from)\b|payment.*thank you/i.test(raw);
}
