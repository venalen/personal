import { Split, splitError, splitShares } from '../splits';

interface Props {
  amountCents: number;
  split: Split;
  onChange: (split: Split) => void;
  user1Name: string;
  user2Name: string;
}

/** Chooses how an expense is split. Its height stays the same in both modes. */
export default function SplitFields({ amountCents, split, onChange, user1Name, user2Name }: Props) {
  const { mode, user1Percent } = split;
  const { user1Cents, user2Cents } = splitShares(amountCents, split);
  const error = splitError(amountCents, split);
  // The server decides who takes the odd cent of an even split, to keep it fair over time
  const oddCent = mode === 'percentage' && user1Percent === 50 && amountCents % 2 !== 0;

  return (
    <div className="split-fields">
      <div className="split-mode-toggle">
        <button type="button" className={mode === 'percentage' ? 'active' : ''} onClick={() => onChange({ ...split, mode: 'percentage' })}>
          Percentage
        </button>
        <button type="button" className={mode === 'offset' ? 'active' : ''} onClick={() => onChange({ ...split, mode: 'offset' })}>
          + Offset
        </button>
      </div>
      <div className="split-area">
        <div className="split-select" style={mode !== 'percentage' ? { visibility: 'hidden' } : undefined}>
          <div className="split-inputs">
            <label>{user1Name}:</label>
            <div className="percent-input-wrapper">
              <input
                type="number"
                aria-label={`${user1Name}'s percentage`}
                value={user1Percent}
                onChange={(e) => onChange({
                  ...split,
                  user1Percent: Math.max(0, Math.min(100, parseInt(e.target.value) || 0)),
                })}
                min="0"
                max="100"
              />
              <span className="percent-suffix">%</span>
            </div>
            <label>{user2Name}:</label>
            <span>{100 - user1Percent}%</span>
          </div>
        </div>
        <div className="split-select" style={mode !== 'offset' ? { visibility: 'hidden' } : undefined}>
          <div className="split-offset-inputs">
            <label className="split-offset-input">
              {user1Name}: +$
              <input
                type="number"
                value={split.offsetUser1}
                onChange={(e) => onChange({ ...split, offsetUser1: e.target.value })}
                min="0"
                step="0.01"
                disabled={!amountCents}
                placeholder="0.00"
              />
            </label>
            <label className="split-offset-input">
              {user2Name}: +$
              <input
                type="number"
                value={split.offsetUser2}
                onChange={(e) => onChange({ ...split, offsetUser2: e.target.value })}
                min="0"
                step="0.01"
                disabled={!amountCents}
                placeholder="0.00"
              />
            </label>
          </div>
        </div>
      </div>
      {error ? (
        <div className="split-error">{error}</div>
      ) : (
        <div className="split-preview">
          {user1Name}: ${(user1Cents / 100).toFixed(2)} / {user2Name}: ${(user2Cents / 100).toFixed(2)}
          {oddCent && ' (odd cent alternates)'}
        </div>
      )}
    </div>
  );
}
