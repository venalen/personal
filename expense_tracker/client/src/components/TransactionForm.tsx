import { useState, useEffect, useRef } from 'react';
import { User } from '../types';
import { createTransaction, errorMessage } from '../api';
import { today } from '../dates';
import { EVEN_SPLIT, splitError, splitToApi } from '../splits';
import SplitFields from './SplitFields';

interface Props {
  currentUser: User;
  onCreated: () => void;
  user1Name: string;
  user2Name: string;
}

export default function TransactionForm({ currentUser, onCreated, user1Name, user2Name }: Props) {
  const [description, setDescription] = useState('');
  const [notes, setNotes] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(today());
  const [paidBy, setPaidBy] = useState<User>(currentUser);
  const [split, setSplit] = useState(EVEN_SPLIT);
  const [submitting, setSubmitting] = useState(false);
  const [saveError, setSaveError] = useState('');
  const descriptionRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setPaidBy(currentUser);
  }, [currentUser]);

  const amountCents = Math.round((parseFloat(amount) || 0) * 100);
  const offsetError = splitError(amountCents, split);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = parseFloat(amount);
    if (!description || isNaN(parsed) || parsed <= 0) return;
    if (offsetError) return;

    setSubmitting(true);
    setSaveError('');
    try {
      await createTransaction({
        description,
        notes,
        amount: parsed,
        date,
        paidBy,
        ...splitToApi(amountCents, split),
      });
    } catch (err) {
      setSaveError(errorMessage(err));
      return;
    } finally {
      setSubmitting(false);
    }
    setDescription('');
    setNotes('');
    setAmount('');
    setDate(today());
    setPaidBy(currentUser);
    setSplit(EVEN_SPLIT);
    descriptionRef.current?.focus();
    onCreated();
  }

  return (
    <form className="transaction-form" onSubmit={handleSubmit}>
      <h3>Add Expense</h3>
      <div className="paid-by-toggle">
        <label>Paid by:</label>
        <div className="split-mode-toggle">
          <button type="button" className={paidBy === 'user1' ? 'active' : ''} onClick={() => setPaidBy('user1')}>{user1Name}</button>
          <button type="button" className={paidBy === 'user2' ? 'active' : ''} onClick={() => setPaidBy('user2')}>{user2Name}</button>
        </div>
      </div>
      <input
        ref={descriptionRef}
        type="text"
        placeholder="Description"
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        required
      />
      <input
        type="text"
        placeholder="Notes (optional)"
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
      />
      <div className="amount-input-wrapper">
        <span className="amount-prefix">$</span>
        <input
          type="text"
          inputMode="decimal"
          placeholder="0.00"
          value={amount}
          onChange={(e) => {
            const val = e.target.value;
            if (val === '' || /^\d*\.?\d{0,2}$/.test(val)) setAmount(val);
          }}
          required
        />
      </div>
      <input
        type="date"
        value={date}
        onChange={(e) => setDate(e.target.value)}
        required
      />
      <SplitFields amountCents={amountCents} split={split} onChange={setSplit} user1Name={user1Name} user2Name={user2Name} />
      {saveError && <div className="form-error" role="alert">{saveError}</div>}
      <button type="submit" disabled={submitting || !!offsetError}>
        {submitting ? 'Adding...' : 'Add Expense'}
      </button>
    </form>
  );
}
