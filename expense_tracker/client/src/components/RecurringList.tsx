import { useState } from 'react';
import { User, RecurringRule } from '../types';
import { deleteRecurring, activateRecurring, deactivateRecurring, errorMessage } from '../api';
import { formatDate, today } from '../dates';
import RecurringForm from './RecurringForm';
import Toggle from './Toggle';

interface Props {
  currentUser: User;
  rules: RecurringRule[];
  onChanged: () => void;
  user1Name: string;
  user2Name: string;
}

/** Whether a rule has no charges left before its end date. A paused rule can still have some. */
function isCompleted(rule: RecurringRule): boolean {
  if (!rule.end_date) return false;
  const endDate = rule.end_date.slice(0, 10);
  return rule.next_occurrence.slice(0, 10) > endDate || endDate < today();
}

export default function RecurringList({ currentUser, rules, onChanged, user1Name, user2Name }: Props) {
  const [showForm, setShowForm] = useState(false);
  const [editingRule, setEditingRule] = useState<RecurringRule | null>(null);
  const [showCompleted, setShowCompleted] = useState(false);
  const [actionError, setActionError] = useState('');

  function resolveName(user: string) {
    return user === 'user1' ? user1Name : user2Name;
  }

  async function runAction(action: () => Promise<unknown>) {
    setActionError('');
    try {
      await action();
      onChanged();
    } catch (err) {
      setActionError(errorMessage(err));
    }
  }

  async function handleDelete(id: number) {
    await runAction(() => deleteRecurring(id));
  }

  async function handleToggleActive(rule: RecurringRule) {
    await runAction(() => (rule.active ? deactivateRecurring(rule.id) : activateRecurring(rule.id)));
  }

  function handleEdit(rule: RecurringRule) {
    setEditingRule(rule);
    setShowForm(true);
  }

  function handleSaved() {
    setShowForm(false);
    setEditingRule(null);
    onChanged();
  }

  function handleCancel() {
    setShowForm(false);
    setEditingRule(null);
  }

  if (showForm) {
    return (
      <RecurringForm
        currentUser={currentUser}
        onSaved={handleSaved}
        onCancel={handleCancel}
        user1Name={user1Name}
        user2Name={user2Name}
        editingRule={editingRule}
      />
    );
  }

  const current = rules.filter((rule) => !isCompleted(rule));
  const completed = rules.filter(isCompleted);

  function renderRule(rule: RecurringRule) {
    const done = isCompleted(rule);
    let status = `Next: ${formatDate(rule.next_occurrence)}`;
    if (done && rule.end_date) status = `End date: ${formatDate(rule.end_date)}`;
    else if (!rule.active) status = 'Paused';
    return (
      <li key={rule.id} className={`recurring-item${rule.active && !done ? '' : ' inactive'}`}>
        <div className="recurring-item-main">
          <span className="recurring-desc">{rule.description}</span>
          <span className="recurring-amount">${(rule.amount_cents / 100).toFixed(2)}</span>
        </div>
        <div className="recurring-item-details">
          <span>Day {rule.day_of_month}</span>
          <span>Paid by {resolveName(rule.paid_by)}</span>
          <span>
            {rule.split_mode === 'percentage'
              ? `${rule.split_user1_percent}/${100 - rule.split_user1_percent}`
              : 'Offset'}
          </span>
          <span className="recurring-next-date">{status}</span>
        </div>
        <div className="recurring-item-actions">
          <button className="recurring-action-btn" onClick={() => handleEdit(rule)}>Edit</button>
          {!done && (
            <button className="recurring-action-btn" onClick={() => handleToggleActive(rule)}>
              {rule.active ? 'Pause' : 'Resume'}
            </button>
          )}
          <button className="recurring-action-btn delete" onClick={() => handleDelete(rule.id)}>Delete</button>
        </div>
      </li>
    );
  }

  return (
    <div className="recurring-section">
      <div className="recurring-header">
        <h3>Recurring</h3>
        <button className="add-recurring-btn" onClick={() => setShowForm(true)}>+ Add</button>
      </div>
      {actionError && <div className="form-error" role="alert">{actionError}</div>}
      {current.length === 0 ? (
        <p className="recurring-empty">{rules.length === 0 ? 'No recurring rules yet.' : 'No current recurring rules.'}</p>
      ) : (
        <ul className="recurring-list">{current.map(renderRule)}</ul>
      )}
      {completed.length > 0 && (
        <Toggle open={showCompleted} onToggle={() => setShowCompleted(!showCompleted)}>Completed ({completed.length})</Toggle>
      )}
      {showCompleted && <ul className="recurring-list">{completed.map(renderRule)}</ul>}
    </div>
  );
}
