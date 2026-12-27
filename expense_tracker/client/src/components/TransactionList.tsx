import { useState } from 'react';
import { Transaction, Payment, User } from '../types';
import { deleteTransaction, deletePayment, errorMessage, updateTransaction, updatePayment } from '../api';
import { formatDate } from '../dates';
import { EVEN_SPLIT, savedShares, splitError, splitFromSaved, splitToApi } from '../splits';
import SplitFields from './SplitFields';

interface Props {
  currentUser: User;
  transactions: Transaction[];
  payments: Payment[];
  onChanged: () => void;
  user1Name: string;
  user2Name: string;
}

function displayName(user: string, user1Name: string, user2Name: string): string {
  return user === 'user1' ? user1Name : user2Name;
}

function formatDollars(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

type ListItem =
  | { type: 'transaction'; data: Transaction; sortDate: string; sortCreated: string }
  | { type: 'payment'; data: Payment; sortDate: string; sortCreated: string };

export default function TransactionList({
  currentUser,
  transactions,
  payments,
  onChanged,
  user1Name,
  user2Name,
}: Props) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<Record<string, string>>({});
  const [editSplit, setEditSplit] = useState(EVEN_SPLIT);
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState('');

  const u1Short = user1Name.charAt(0);
  const u2Short = user2Name.charAt(0);

  const items: ListItem[] = [
    ...transactions.map((t) => ({
      type: 'transaction' as const,
      data: t,
      sortDate: t.date,
      sortCreated: t.created_at,
    })),
    ...payments.map((p) => ({
      type: 'payment' as const,
      data: p,
      sortDate: p.date,
      sortCreated: p.created_at,
    })),
  ].sort((a, b) => {
    const dateCmp = b.sortDate.localeCompare(a.sortDate);
    if (dateCmp !== 0) return dateCmp;
    return b.sortCreated.localeCompare(a.sortCreated);
  });

  /** Runs a change, then refreshes. On failure, shows why and returns false. */
  async function runAction(action: () => Promise<unknown>): Promise<boolean> {
    setActionError('');
    try {
      await action();
      onChanged();
      return true;
    } catch (err) {
      setActionError(errorMessage(err));
      return false;
    }
  }

  async function handleDeleteTransaction(id: number) {
    await runAction(() => deleteTransaction(id));
  }

  async function handleDeletePayment(id: number) {
    await runAction(() => deletePayment(id));
  }

  function startEditTransaction(t: Transaction) {
    setEditingId(`t-${t.id}`);
    setEditForm({
      description: t.description,
      notes: t.notes || '',
      amount: (t.amount_cents / 100).toFixed(2),
      date: t.date.slice(0, 10),
      paidBy: t.paid_by,
    });
    setEditSplit(splitFromSaved(t.amount_cents, t));
  }

  function startEditPayment(p: Payment) {
    setEditingId(`p-${p.id}`);
    setEditForm({
      amount: (p.amount_cents / 100).toFixed(2),
      date: p.date.slice(0, 10),
    });
  }

  function cancelEdit() {
    setEditingId(null);
    setEditForm({});
    setActionError('');
  }

  async function saveEditTransaction(id: number) {
    const parsed = parseFloat(editForm.amount);
    if (!editForm.description || isNaN(parsed) || parsed <= 0) return;

    const amountCents = Math.round(parsed * 100);
    if (splitError(amountCents, editSplit)) return;

    setSaving(true);
    const saved = await runAction(() => updateTransaction(id, {
      description: editForm.description,
      notes: editForm.notes,
      amount: parsed,
      date: editForm.date,
      paidBy: editForm.paidBy,
      ...splitToApi(amountCents, editSplit),
    }));
    setSaving(false);
    if (!saved) return;
    setEditingId(null);
    setEditForm({});
  }

  async function saveEditPayment(id: number) {
    const parsed = parseFloat(editForm.amount);
    if (isNaN(parsed) || parsed <= 0) return;
    setSaving(true);
    const saved = await runAction(() => updatePayment(id, {
      amount: parsed,
      date: editForm.date,
    }));
    setSaving(false);
    if (!saved) return;
    setEditingId(null);
    setEditForm({});
  }

  if (items.length === 0 && !actionError) {
    return <p className="empty-list">No transactions yet.</p>;
  }

  return (
    <div className="transaction-list">
      {actionError && <div className="form-error" role="alert">{actionError}</div>}
      <ul>
        {items.map((item) => {
          if (item.type === 'transaction') {
            const t = item.data;
            const isEditing = editingId === `t-${t.id}`;

            if (isEditing) {
              const editAmountCents = Math.round((parseFloat(editForm.amount) || 0) * 100);

              return (
                <li key={`t-${t.id}`} className="list-item transaction-item">
                  <div className="edit-form-inline">
                    <div className="paid-by-toggle">
                      <label>Paid by:</label>
                      <div className="split-mode-toggle">
                        <button type="button" className={editForm.paidBy === 'user1' ? 'active' : ''} onClick={() => setEditForm({ ...editForm, paidBy: 'user1' })}>{user1Name}</button>
                        <button type="button" className={editForm.paidBy === 'user2' ? 'active' : ''} onClick={() => setEditForm({ ...editForm, paidBy: 'user2' })}>{user2Name}</button>
                      </div>
                    </div>
                    <input
                      type="text"
                      value={editForm.description}
                      onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
                      placeholder="Description"
                    />
                    <input
                      type="text"
                      value={editForm.notes}
                      onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })}
                      placeholder="Notes"
                    />
                    <div className="amount-input-wrapper">
                      <span className="amount-prefix">$</span>
                      <input
                        type="text"
                        inputMode="decimal"
                        placeholder="0.00"
                        value={editForm.amount}
                        onChange={(e) => {
                          const val = e.target.value;
                          if (val === '' || /^\d*\.?\d{0,2}$/.test(val)) setEditForm({ ...editForm, amount: val });
                        }}
                      />
                    </div>
                    <input
                      type="date"
                      value={editForm.date}
                      onChange={(e) => setEditForm({ ...editForm, date: e.target.value })}
                    />
                    <SplitFields
                      amountCents={editAmountCents}
                      split={editSplit}
                      onChange={setEditSplit}
                      user1Name={user1Name}
                      user2Name={user2Name}
                    />
                    <div className="edit-actions">
                      <button className="save-btn" onClick={() => saveEditTransaction(t.id)} disabled={saving || !!splitError(editAmountCents, editSplit)}>
                        Save
                      </button>
                      <button className="cancel-btn" onClick={cancelEdit}>Cancel</button>
                    </div>
                  </div>
                </li>
              );
            }

            const { user1Cents, user2Cents } = savedShares(t.amount_cents, t);
            const splitDisplay = `${u1Short}: ${formatDollars(user1Cents)} / ${u2Short}: ${formatDollars(user2Cents)}`;

            return (
              <li key={`t-${t.id}`} className="list-item transaction-item">
                <div className="item-main">
                  <div className="item-description">
                    <strong>{t.description}</strong>
                    {t.recurring_rule_id && <span className="recurring-badge">recurring</span>}
                    {t.notes && <span className="notes"> — {t.notes}</span>}
                  </div>
                  <div className="item-details">
                    <span className="item-amount">{formatDollars(t.amount_cents)}</span>
                    <span className="item-meta">
                      paid by <span className={`user-pill user-pill--${t.paid_by}`}>{displayName(t.paid_by, user1Name, user2Name)}</span> &middot; {formatDate(t.date)}
                      {' '}&middot; {splitDisplay}
                    </span>
                  </div>
                </div>
                <button
                  className="edit-btn"
                  onClick={() => startEditTransaction(t)}
                  title="Edit"
                >
                  &#9998;
                </button>
                <button
                  className="delete-btn"
                  onClick={() => handleDeleteTransaction(t.id)}
                  title="Delete"
                >
                  &times;
                </button>
              </li>
            );
          } else {
            const p = item.data;
            const isEditing = editingId === `p-${p.id}`;

            if (isEditing) {
              return (
                <li key={`p-${p.id}`} className="list-item payment-item">
                  <div className="edit-form-inline">
                    <div className="amount-input-wrapper">
                      <span className="amount-prefix">$</span>
                      <input
                        type="text"
                        inputMode="decimal"
                        placeholder="0.00"
                        value={editForm.amount}
                        onChange={(e) => {
                          const val = e.target.value;
                          if (val === '' || /^\d*\.?\d{0,2}$/.test(val)) setEditForm({ ...editForm, amount: val });
                        }}
                      />
                    </div>
                    <input
                      type="date"
                      value={editForm.date}
                      onChange={(e) => setEditForm({ ...editForm, date: e.target.value })}
                    />
                    <div className="edit-actions">
                      <button className="save-btn" onClick={() => saveEditPayment(p.id)} disabled={saving}>
                        Save
                      </button>
                      <button className="cancel-btn" onClick={cancelEdit}>Cancel</button>
                    </div>
                  </div>
                </li>
              );
            }

            return (
              <li key={`p-${p.id}`} className="list-item payment-item">
                <div className="item-main">
                  <div className="item-description">
                    <strong>Payment</strong>
                  </div>
                  <div className="item-details">
                    <span className="item-amount">{formatDollars(p.amount_cents)}</span>
                    <span className="item-meta">
                      <span className={`user-pill user-pill--${p.paid_by}`}>{displayName(p.paid_by, user1Name, user2Name)}</span> paid <span className={`user-pill user-pill--${p.paid_to}`}>{displayName(p.paid_to, user1Name, user2Name)}</span> &middot;{' '}
                      {formatDate(p.date)}
                    </span>
                  </div>
                </div>
                <button
                  className="edit-btn"
                  onClick={() => startEditPayment(p)}
                  title="Edit"
                >
                  &#9998;
                </button>
                <button
                  className="delete-btn"
                  onClick={() => handleDeletePayment(p.id)}
                  title="Delete"
                >
                  &times;
                </button>
              </li>
            );
          }
        })}
      </ul>
    </div>
  );
}
