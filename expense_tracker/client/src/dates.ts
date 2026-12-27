/** Today as YYYY-MM-DD in the user's time zone. toISOString() would give the UTC date. */
export function today(now = new Date()): string {
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

// Shared because building one for every row makes long lists slow
const dateFormat = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

/** Formats a YYYY-MM-DD date, with or without a time after it, as "Mar 3, 2026". */
export function formatDate(date: string): string {
  const [year, month, day] = date.slice(0, 10).split('-').map(Number);
  return dateFormat.format(new Date(year, month - 1, day));
}
