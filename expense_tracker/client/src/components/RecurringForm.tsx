import { useState, useEffect } from 'react';
import { User, RecurringRule } from '../types';
import { createRecurring, errorMessage, updateRecurring } from '../api';
import { today } from '../dates';
import { EVEN_SPLIT, splitError, splitFromSaved, splitToApi } from '../splits';
import SplitFields from './SplitFields';

interface Props {
  currentUser: User;
  onSaved: () => void;
  onCancel: () => void;
  user1Name: string;
  user2Name: string;
  editingRule?: RecurringRule | null;
}

export default function RecurringForm({ currentUser, onSaved, onCancel, user1Name, user2Name, editingRule }: Props) {
  const [description, setDescription] = useState('');
  const [notes, setNotes] = useState('');
  const [amount, setAmount] = useState('');
  const [paidBy, setPaidBy] = useState<User>(currentUser);
  const [split, setSplit] = useState(EVEN_SPLIT);
  const [dayOfMonth, setDayOfMonth] = useState('1');
  const [startDate, setStartDate] = useState(today());
  const [endDate, setEndDate] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [saveError, setSaveError] = useState('');

  useEffect(() => {
    if (editingRule) {
      setDescription(editingRule.description);
      setNotes(editingRule.notes || '');
      setAmount((editingRule.amount_cents / 100).toFixed(2));
      setPaidBy(editingRule.paid_by);
      setSplit(splitFromSaved(editingRule.amount_cents, editingRule));
      setDayOfMonth(String(editingRule.day_of_month));
      setStartDate(editingRule.start_date.slice(0, 10));
      setEndDate(editingRule.end_date ? editingRule.end_date.slice(0, 10) : '');
    }
  }, [editingRule]);

  const amountCents = Math.round((parseFloat(amount) || 0) * 100);
  const offsetError = splitError(amountCents, split);

  const parsedDay = parseInt(dayOfMonth);
  const dayValid = !isNaN(parsedDay) && parsedDay >= 1 && parsedDay <= 31;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = parseFloat(amount);
    if (!description || isNaN(parsed) || parsed <= 0) return;
    if (offsetError || !dayValid) return;

    setSubmitting(true);
    const data = {
      description,
      notes,
      amount: parsed,
      paidBy,
      ...splitToApi(amountCents, split),
      dayOfMonth: parsedDay,
      startDate,
      endDate: endDate || undefined,
    };

    setSaveError('');
    try {
      if (editingRule) {
        await updateRecurring(editingRule.id, data);
      } else {
        await createRecurring(data);
      }
    } catch (err) {
      setSaveError(errorMessage(err));
      return;
    } finally {
      setSubmitting(false);
    }
    onSaved();
  }

  return (
    <form className="recurring-form" onSubmit={handleSubmit}>
      <h3>{editingRule ? 'Edit Recurring' : 'Add Recurring'}</h3>
      <div className="paid-by-toggle">
        <label>Paid by:</label>
        <div className="split-mode-toggle">
          <button type="button" className={paidBy === 'user1' ? 'active' : ''} onClick={() => setPaidBy('user1')}>{user1Name}</button>
          <button type="button" className={paidBy === 'user2' ? 'active' : ''} onClick={() => setPaidBy('user2')}>{user2Name}</button>
        </div>
      </div>
      <input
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
      <div className="recurring-schedule">
        <label>Day of month:</label>
        <input
          type="number"
          min={1}
          max={31}
          value={dayOfMonth}
          onChange={(e) => setDayOfMonth(e.target.value)}
        />
        {parsedDay > 28 && (
          <span className="recurring-hint">Will use last day of shorter months</span>
        )}
      </div>
      <div className="recurring-dates">
        <div>
          <label>Start date:</label>
          <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} required />
        </div>
        <div>
          <label>End date (optional):</label>
          <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
        </div>
      </div>
      {editingRule && (
        <div className="recurring-next">
          Next occurrence: {new Date(editingRule.next_occurrence.slice(0, 10) + 'T00:00:00').toLocaleDateString()}
        </div>
      )}
      <SplitFields amountCents={amountCents} split={split} onChange={setSplit} user1Name={user1Name} user2Name={user2Name} />
      {saveError && <div className="form-error" role="alert">{saveError}</div>}
      <div className="recurring-form-actions">
        <button type="submit" disabled={submitting || !!offsetError || !dayValid}>
          {submitting ? 'Saving...' : editingRule ? 'Update' : 'Add Recurring'}
        </button>
        <button type="button" className="cancel-btn" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}
