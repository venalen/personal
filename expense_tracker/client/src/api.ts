import {
  Transaction, Payment, Balance, RecurringRule, User,
  HandledLine, Draft, DraftToAdd, ImportResult,
} from './types';
import { ApiSplit } from './splits';

const BASE = '/api';

let onUnauthorized = () => {};

/** Called when the server says the session is missing or has expired. */
export function setUnauthorizedHandler(handler: () => void) {
  onUnauthorized = handler;
}

/** Throws an Error with a message that can be shown to the user. */
async function request<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new Error("Can't reach the server. Check your connection and try again.");
  }
  if (!res.ok) {
    if (res.status === 401) onUnauthorized();
    const data = await res.json().catch(() => null);
    throw new Error(data?.error ?? 'Something went wrong. Please try again.');
  }
  return res.status === 204 ? (undefined as T) : res.json();
}

export function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : 'Something went wrong. Please try again.';
}

export async function fetchSession(): Promise<{ authenticated: boolean }> {
  return request('/session');
}

export async function login(passphrase: string): Promise<void> {
  await request('/session', 'POST', { passphrase });
}

export async function fetchConfig(): Promise<{ user1Name: string; user2Name: string }> {
  return request('/config');
}

export async function fetchTransactions(): Promise<Transaction[]> {
  return request('/transactions');
}

export async function createTransaction(data: ApiSplit & {
  description: string;
  notes: string;
  amount: number;
  date: string;
  paidBy: string;
}): Promise<Transaction> {
  return request('/transactions', 'POST', data);
}

export async function updateTransaction(id: number, data: ApiSplit & {
  description: string;
  notes: string;
  amount: number;
  date: string;
  paidBy: string;
}): Promise<Transaction> {
  return request(`/transactions/${id}`, 'PUT', data);
}

export async function deleteTransaction(id: number): Promise<void> {
  await request(`/transactions/${id}`, 'DELETE');
}

export async function fetchPayments(): Promise<Payment[]> {
  return request('/payments');
}

export async function createPayment(data: {
  amount: number;
  date: string;
  paidBy: string;
  paidTo: string;
}): Promise<Payment> {
  return request('/payments', 'POST', data);
}

export async function updatePayment(id: number, data: {
  amount: number;
  date: string;
}): Promise<Payment> {
  return request(`/payments/${id}`, 'PUT', data);
}

export async function deletePayment(id: number): Promise<void> {
  await request(`/payments/${id}`, 'DELETE');
}

export async function fetchBalance(): Promise<Balance> {
  return request('/balance');
}

export async function fetchRecurring(): Promise<RecurringRule[]> {
  return request('/recurring');
}

export async function createRecurring(data: ApiSplit & {
  description: string;
  notes: string;
  amount: number;
  paidBy: string;
  dayOfMonth: number;
  startDate: string;
  endDate?: string;
}): Promise<RecurringRule> {
  return request('/recurring', 'POST', data);
}

export async function updateRecurring(id: number, data: ApiSplit & {
  description: string;
  notes: string;
  amount: number;
  paidBy: string;
  dayOfMonth: number;
  startDate: string;
  endDate?: string;
}): Promise<RecurringRule> {
  return request(`/recurring/${id}`, 'PUT', data);
}

export async function deleteRecurring(id: number): Promise<void> {
  await request(`/recurring/${id}`, 'DELETE');
}

export async function activateRecurring(id: number): Promise<RecurringRule> {
  return request(`/recurring/${id}/activate`, 'PUT');
}

export async function deactivateRecurring(id: number): Promise<RecurringRule> {
  return request(`/recurring/${id}/deactivate`, 'PUT');
}

export async function importBankFile(user: User, csv: string): Promise<ImportResult> {
  return request('/imports', 'POST', { user, csv });
}

export async function undoImport(user: User, importId: number): Promise<void> {
  await request(`/imports/${importId}?user=${user}`, 'DELETE');
}

export async function fetchDrafts(user: User): Promise<Draft[]> {
  return request(`/imports/drafts?user=${user}`);
}

export async function addDrafts(user: User, lines: DraftToAdd[]): Promise<void> {
  await request('/imports/drafts/add', 'POST', { user, lines });
}

export async function skipDrafts(user: User, ids: number[]): Promise<void> {
  await request('/imports/drafts/skip', 'POST', { user, ids });
}

export async function fetchSkipped(user: User): Promise<HandledLine[]> {
  return request(`/imports/skipped?user=${user}`);
}

export async function fetchLines(user: User, ids: number[]): Promise<HandledLine[]> {
  return request('/imports/lines', 'POST', { user, ids });
}

export async function deleteSkipped(user: User, ids: number[]): Promise<void> {
  await request('/imports/skipped/delete', 'POST', { user, ids });
}

export async function restoreSkipped(user: User, ids: number[]): Promise<void> {
  await request('/imports/skipped/restore', 'POST', { user, ids });
}
