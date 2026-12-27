import { createHash } from 'crypto';
import { fail, isRealDate, MAX_INT } from './validation';

const MAX_LINES = 5000;

export interface BankLine {
  date: string;
  /** Positive is money spent, negative is money received. */
  amountCents: number;
  description: string;
  fingerprint: string;
  /** 1 for the first line with this fingerprint in the file, 2 for the second, and so on. */
  occurrence: number;
}

interface Format {
  id: string;
  label: string;
  /** Header names that identify the format. Matched ignoring case and order. */
  columns: string[];
  date: string;
  /** A second date, which also tells lines apart. */
  postedDate?: string;
  description: string;
  reference?: string;
  /** Money received is positive here. Spending is negative, or in the debit column if there is one. */
  amount: string;
  debit?: string;
  /** Lines that aren't transactions. */
  isIgnored?: (get: (column: string) => string) => boolean;
  isPending?: (get: (column: string) => string) => boolean;
}

const FORMATS: Format[] = [
  {
    id: 'bofa-card',
    label: 'Bank of America card',
    columns: ['posted date', 'reference number', 'payee', 'address', 'amount'],
    date: 'posted date',
    description: 'payee',
    reference: 'reference number',
    amount: 'amount',
  },
  {
    id: 'bofa-checking',
    label: 'Bank of America checking',
    columns: ['date', 'description', 'amount', 'running bal.'],
    date: 'date',
    description: 'description',
    amount: 'amount',
    // The opening balance is listed as a line with no amount
    isIgnored: (get) => !get('amount') && /^beginning\s+balance/i.test(get('description')),
  },
  {
    id: 'chase-checking',
    label: 'Chase checking',
    columns: ['details', 'posting date', 'description', 'amount', 'type', 'balance'],
    date: 'posting date',
    description: 'description',
    amount: 'amount',
    // Chase only fills in the balance once a transaction has posted
    isPending: (get) => get('balance') === '',
  },
  {
    id: 'chase-card',
    label: 'Chase card',
    columns: ['transaction date', 'post date', 'description', 'category', 'type', 'amount'],
    date: 'transaction date',
    postedDate: 'post date',
    description: 'description',
    amount: 'amount',
  },
  {
    id: 'capital-one-card',
    label: 'Capital One card',
    columns: ['transaction date', 'posted date', 'card no.', 'description', 'debit', 'credit'],
    date: 'transaction date',
    postedDate: 'posted date',
    description: 'description',
    amount: 'credit',
    debit: 'debit',
  },
];

export function formatLabel(id: string): string {
  return FORMATS.find((f) => f.id === id)?.label ?? id;
}

/** Splits CSV text into rows, keeping the line each row starts on for error messages. */
function parseCsv(text: string): { line: number; cells: string[] }[] {
  const rows: { line: number; cells: string[] }[] = [];
  let cells: string[] = [];
  let cell = '';
  let quoted = false;
  let line = 1;
  let rowLine = 1;

  const endRow = () => {
    cells.push(cell);
    if (cells.some((c) => c.trim() !== '')) rows.push({ line: rowLine, cells });
    cells = [];
    cell = '';
  };

  const input = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  for (let i = 0; i < input.length; i++) {
    const char = input[i];
    if (char === '\n') line++;
    if (quoted) {
      if (char !== '"') cell += char;
      else if (input[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = false;
    } else if (char === '"' && cell.trim() === '') {
      cell = '';
      quoted = true;
    } else if (char === ',') {
      cells.push(cell);
      cell = '';
    } else if (char === '\n') {
      endRow();
      rowLine = line;
    } else cell += char;
  }
  if (quoted) fail("This file is incomplete or isn't a CSV. Try downloading it again.");
  endRow();
  return rows;
}

function parseDate(value: string): string | null {
  const us = /^(\d{1,2})\/(\d{1,2})\/([1-9]\d{3})$/.exec(value);
  const iso = us ? `${us[3]}-${us[1].padStart(2, '0')}-${us[2].padStart(2, '0')}` : value;
  return isRealDate(iso) ? iso : null;
}

/** Reads "-1,234.50", "$12" or "(12.00)" as cents, without going through floating point. */
function parseCents(value: string): number | null {
  const match = /^(\()?([-+])?\$?([-+])?(\d+|\d{1,3}(?:,\d{3})+)?(?:\.(\d{1,2}))?(\))?$/.exec(value);
  if (!match) return null;
  const [, open, sign1, sign2, whole, fraction, close] = match;
  if ((!whole && !fraction) || !!open !== !!close || (sign1 && sign2)) return null;
  const cents = Number((whole ?? '0').replace(/,/g, '')) * 100 + Number((fraction ?? '').padEnd(2, '0'));
  if (cents > MAX_INT) return null;
  return open || sign1 === '-' || sign2 === '-' ? 0 - cents : cents;
}

/**
 * Reads a bank export. Any line that can't be read rejects the whole file,
 * so that nothing goes missing unnoticed.
 */
export function readBankCsv(text: string) {
  const rows = parseCsv(text);

  // Some exports have a summary above the header
  let format: Format | undefined;
  let header: string[] = [];
  const headerIndex = rows.findIndex((row) => {
    header = row.cells.map((c) => c.trim().toLowerCase());
    format = FORMATS.find((f) => f.columns.every((column) => header.includes(column)));
    return format !== undefined;
  });
  if (!format || headerIndex === -1) {
    const found = rows[0]?.cells.map((c) => c.trim()).filter(Boolean).join(', ').slice(0, 200);
    fail(
      `This file's columns aren't recognised. Supported: ${FORMATS.map((f) => f.label).join(', ')}.` +
        (found ? ` The file starts with: ${found}` : '')
    );
  }
  const { id, label, date: dateColumn, postedDate, description: descriptionColumn, reference, amount: amountColumn, debit: debitColumn, isIgnored, isPending } = format;

  const lines: BankLine[] = [];
  const seen = new Map<string, number>();
  let pending = 0;

  for (const { line, cells } of rows.slice(headerIndex + 1)) {
    const get = (column: string) => (cells[header.indexOf(column)] ?? '').trim();
    const description = get(descriptionColumn).replace(/\s+/g, ' ');

    if (isIgnored?.(get)) continue;
    if (isPending?.(get)) {
      pending++;
      continue;
    }

    const date = parseDate(get(dateColumn));
    const posted = postedDate ? parseDate(get(postedDate)) : '';
    if (date === null || posted === null) fail(`Line ${line} of the file has a date that can't be read. Nothing was imported.`);

    const debit = debitColumn ? get(debitColumn) : '';
    const amount = get(amountColumn);
    const cents = debit && amount ? null : parseCents(debit || amount);
    if (cents === null) fail(`Line ${line} of the file has an amount that can't be read. Nothing was imported.`);
    const amountCents = debit ? cents : 0 - cents;
    if (!description || description.includes('\0')) fail(`Line ${line} of the file has no readable description. Nothing was imported.`);
    if (amountCents === 0) continue;

    // The bank's own reference is steadier than its wording, where there is one
    const identity = (reference && get(reference)) || description.toLowerCase();
    const fingerprint = createHash('sha256')
      .update(JSON.stringify([date, posted, amountCents, identity]))
      .digest('hex');
    const occurrence = (seen.get(fingerprint) ?? 0) + 1;
    seen.set(fingerprint, occurrence);
    lines.push({ date, amountCents, description, fingerprint, occurrence });
  }

  if (lines.length > MAX_LINES) fail(`This file has more than ${MAX_LINES} lines. Export a shorter date range.`);
  return { format: id, label, lines, pending };
}
