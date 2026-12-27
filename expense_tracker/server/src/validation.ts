import { RequestParamHandler } from 'express';
import { HttpError } from './errors';
import { validateOffsets } from './splits';

export const MAX_INT = 2147483647; // Postgres INTEGER

type Body = Record<string, unknown>;
type User = 'user1' | 'user2';
type SplitMode = 'percentage' | 'offset';

export function fail(message: string): never {
  throw new HttpError(400, message);
}

function parseBody(body: unknown): Body {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) fail('Invalid request');
  return body as Body;
}

function parseAmountCents(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) fail('Amount must be a number');
  const cents = Math.round(value * 100);
  if (cents <= 0) fail('Amount must be greater than 0');
  if (cents > MAX_INT) fail('Amount is too large');
  return cents;
}

/** Whether this is a YYYY-MM-DD date that exists, unlike 2026-02-30. */
export function isRealDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function parseDate(value: unknown, label: string): string {
  if (typeof value === 'string' && isRealDate(value)) return value;
  return fail(`${label} must be a valid date`);
}

export function parseUser(value: unknown, label = 'User'): User {
  if (value !== 'user1' && value !== 'user2') fail(`${label} must be user1 or user2`);
  return value;
}

function parseInteger(value: unknown, min: number, max: number, message: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) fail(message);
  return value;
}

function parseText(value: unknown, label: string): string {
  // Postgres text can't hold NUL characters
  if (typeof value !== 'string' || value.includes('\0')) fail(`${label} must be text`);
  return value;
}

function parseExpenseFields(body: Body) {
  const description = body.description == null ? '' : parseText(body.description, 'Description');
  if (!description.trim()) fail('Description is required');

  const amountCents = parseAmountCents(body.amount);
  const { splitMode = 'percentage' } = body;
  if (splitMode !== 'percentage' && splitMode !== 'offset') fail('Split mode must be percentage or offset');

  const offsetMessage = 'Invalid offset: offsets must be whole cents';
  const splitOffsetUser1Cents = parseInteger(body.splitOffsetUser1Cents ?? 0, -MAX_INT, MAX_INT, offsetMessage);
  const splitOffsetUser2Cents = parseInteger(body.splitOffsetUser2Cents ?? 0, -MAX_INT, MAX_INT, offsetMessage);
  if (splitMode === 'offset') {
    const error = validateOffsets(amountCents, splitOffsetUser1Cents, splitOffsetUser2Cents);
    if (error) fail(error);
  }

  return {
    description,
    notes: body.notes == null ? null : parseText(body.notes, 'Notes') || null,
    amountCents,
    paidBy: parseUser(body.paidBy, 'Paid by'),
    splitMode: splitMode as SplitMode,
    splitUser1Percent: parseInteger(body.splitUser1Percent ?? 50, 0, 100, 'Split must be a whole percentage from 0 to 100'),
    splitOffsetUser1Cents,
    splitOffsetUser2Cents,
  };
}

export type TransactionFields = ReturnType<typeof parseTransaction>;

export function parseTransaction(input: unknown) {
  const body = parseBody(input);
  return { ...parseExpenseFields(body), date: parseDate(body.date, 'Date') };
}

export function parseRecurring(input: unknown) {
  const body = parseBody(input);
  const fields = parseExpenseFields(body);
  const dayOfMonth = parseInteger(body.dayOfMonth, 1, 31, 'Day of month must be between 1 and 31');
  const startDate = parseDate(body.startDate, 'Start date');
  const endDate = body.endDate ? parseDate(body.endDate, 'End date') : null;
  if (endDate && endDate < startDate) fail('End date must be on or after start date');
  return { ...fields, dayOfMonth, startDate, endDate };
}

export function parsePaymentUpdate(input: unknown) {
  const body = parseBody(input);
  return { amountCents: parseAmountCents(body.amount), date: parseDate(body.date, 'Date') };
}

export function parsePayment(input: unknown) {
  const body = parseBody(input);
  const paidBy = parseUser(body.paidBy, 'Paid by');
  const paidTo = parseUser(body.paidTo, 'Paid to');
  if (paidBy === paidTo) fail('A payment must be between two different people');
  return { ...parsePaymentUpdate(body), paidBy, paidTo };
}

export function parseImport(input: unknown) {
  const body = parseBody(input);
  return { user: parseUser(body.user), csv: parseText(body.csv, 'File') };
}

function parseIds(values: unknown[]): number[] {
  const ids = values.map((id) => parseInteger(id, 1, MAX_INT, 'Invalid line'));
  if (ids.length === 0) fail('Choose at least one line');
  if (new Set(ids).size !== ids.length) fail('A line was included twice');
  return ids;
}

export function parseLineIds(input: unknown) {
  const body = parseBody(input);
  if (!Array.isArray(body.ids)) fail('Choose at least one line');
  return { user: parseUser(body.user), ids: parseIds(body.ids) };
}

/** Lines to add. The amount and date come from the bank, so they aren't accepted here. */
export function parseLinesToAdd(input: unknown) {
  const body = parseBody(input);
  if (!Array.isArray(body.lines)) fail('Choose at least one line');
  const lines = body.lines.map(parseBody);
  return { user: parseUser(body.user), ids: parseIds(lines.map((l) => l.id)), lines };
}

/** For router.param('id', ...): an id that can't exist is a 404, not a database error. */
export const validateId: RequestParamHandler = (_req, _res, next, id: string) => {
  if (!/^[1-9]\d{0,9}$/.test(id) || Number(id) > MAX_INT) throw new HttpError(404, 'Not found');
  next();
};
