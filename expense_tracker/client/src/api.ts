import { Transaction, Payment, Balance, RecurringRule } from './types';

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

export async function createTransaction(data: {
  description: string;
  notes: string;
  amount: number;
  date: string;
  paidBy: string;
  splitUser1Percent?: number;
  splitMode?: 'percentage' | 'offset';
  splitOffsetUser1Cents?: number;
  splitOffsetUser2Cents?: number;
}): Promise<Transaction> {
  return request('/transactions', 'POST', data);
}

export async function updateTransaction(id: number, data: {
  description: string;
  notes: string;
  amount: number;
  date: string;
  paidBy: string;
  splitUser1Percent?: number;
  splitMode?: 'percentage' | 'offset';
  splitOffsetUser1Cents?: number;
  splitOffsetUser2Cents?: number;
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

export async function createRecurring(data: {
  description: string;
  notes: string;
  amount: number;
  paidBy: string;
  splitUser1Percent?: number;
  splitMode?: 'percentage' | 'offset';
  splitOffsetUser1Cents?: number;
  splitOffsetUser2Cents?: number;
  dayOfMonth: number;
  startDate: string;
  endDate?: string;
}): Promise<RecurringRule> {
  return request('/recurring', 'POST', data);
}

export async function updateRecurring(id: number, data: {
  description: string;
  notes: string;
  amount: number;
  paidBy: string;
  splitUser1Percent?: number;
  splitMode?: 'percentage' | 'offset';
  splitOffsetUser1Cents?: number;
  splitOffsetUser2Cents?: number;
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
