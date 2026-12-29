import { User, Balance, Transaction } from '../types';
import { formatDate } from '../dates';

interface Props {
  currentUser: User;
  balance: Balance | null;
  /** Newest first. */
  transactions: Transaction[];
  user1Name: string;
  user2Name: string;
}

export default function BalanceSummary({ currentUser, balance, transactions, user1Name, user2Name }: Props) {
  if (!balance) return <div className="balance-summary">Loading...</div>;

  const { balanceCents } = balance;
  const dollars = Math.abs(balanceCents / 100).toFixed(2);
  const otherName = currentUser === 'user1' ? user2Name : user1Name;

  // Recurring charges add themselves, so they don't say when this person last entered something
  const latest = transactions.filter((t) => t.paid_by === currentUser && t.recurring_rule_id === null).slice(0, 3);

  let message: string;
  let className = 'balance-summary';

  if (balanceCents === 0) {
    message = 'All settled up!';
    className += ' settled';
  } else if (
    (balanceCents > 0 && currentUser === 'user1') ||
    (balanceCents < 0 && currentUser === 'user2')
  ) {
    // Other person owes current user
    message = `${otherName} owes you $${dollars}`;
    className += ' owed-to-you';
  } else {
    // Current user owes other person
    message = `You owe ${otherName} $${dollars}`;
    className += ' you-owe';
  }

  return (
    <div className={className}>
      <h2>{message}</h2>
      {latest.length > 0 && (
        <div className="latest-expenses">
          <h3>Your latest expenses</h3>
          <ul>
            {latest.map((t) => (
              <li key={t.id}>
                <span>{formatDate(t.date)}</span>
                <span className="latest-description">{t.description}</span>
                <span>${(t.amount_cents / 100).toFixed(2)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
