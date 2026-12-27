import { useCallback, useEffect, useRef, useState } from 'react';
import { BankLine, Draft, ImportResult, User } from '../types';
import {
  addDrafts,
  errorMessage,
  fetchDrafts,
  fetchSkipped,
  importBankFile,
  restoreSkipped,
  skipDrafts,
  undoImport,
} from '../api';
import { formatDate } from '../dates';
import { EVEN_SPLIT, Split, splitError, splitToApi } from '../splits';
import SplitFields from './SplitFields';

interface Props {
  currentUser: User;
  /** Called after expenses are added to the sheet. */
  onAdded: () => void;
  user1Name: string;
  user2Name: string;
}

interface Choices {
  description: string;
  notes: string;
  split: Split;
}

/** Unsaved changes to a draft. Anything not set comes from the server's suggestion. */
type Edits = Partial<Choices> & { selected?: boolean };

/** What's running, so the button that started it can show a spinner. A number is the one line being restored. */
type Task = 'load' | 'upload' | 'undo' | 'add' | 'skip' | 'restore' | number;

function formatAmount(cents: number): string {
  return `${cents < 0 ? '+' : ''}$${(Math.abs(cents) / 100).toFixed(2)}`;
}

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? '' : 's'}`;
}

function draftNotes(draft: Draft): string[] {
  if (!draft.canAdd) return [];
  const notes: string[] = [];
  if (draft.looksLikeTransfer) notes.push('Looks like a card payment or transfer.');
  if (draft.duplicate) {
    const match = draft.duplicate.type === 'payment' ? 'a payment' : `"${draft.duplicate.description}"`;
    notes.push(`Possible duplicate of ${match} on ${formatDate(draft.duplicate.date)}.`);
  }
  return notes;
}

/** Swaps the label for a spinner and a progress message while its task runs. */
function BusyLabel({ busy, message, children }: { busy: boolean; message: string; children: React.ReactNode }) {
  if (!busy) return <>{children}</>;
  return <span role="status"><span className="spinner" aria-hidden="true" />{message}</span>;
}

function ChoicesForm({ draft, choices, onChange, user1Name, user2Name }: {
  draft: Draft;
  choices: Choices;
  onChange: (change: Partial<Choices>) => void;
  user1Name: string;
  user2Name: string;
}) {
  return (
    <div className="import-choices">
      <input
        type="text"
        aria-label="Name"
        value={choices.description}
        onChange={(e) => onChange({ description: e.target.value })}
      />
      <input
        type="text"
        aria-label="Notes"
        placeholder="Notes (optional)"
        value={choices.notes}
        onChange={(e) => onChange({ notes: e.target.value })}
      />
      <SplitFields
        amountCents={draft.amountCents}
        split={choices.split}
        onChange={(split) => onChange({ split })}
        user1Name={user1Name}
        user2Name={user2Name}
      />
    </div>
  );
}

export default function ImportPanel({ currentUser, onAdded, user1Name, user2Name }: Props) {
  const [drafts, setDrafts] = useState<Draft[] | null>(null);
  const [skipped, setSkipped] = useState<BankLine[]>([]);
  const [showSkipped, setShowSkipped] = useState(false);
  const [edits, setEdits] = useState<Record<number, Edits>>({});
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [task, setTask] = useState<Task | null>(null);
  const busy = task !== null;
  const [error, setError] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    const [draftList, skippedList] = await Promise.all([
      fetchDrafts(currentUser),
      fetchSkipped(currentUser),
    ]);
    setDrafts(draftList);
    setSkipped(skippedList);
  }, [currentUser]);

  /** Runs a change, then refreshes. The refresh also runs on failure, in case the list was out of date. */
  const run = useCallback(async (name: Task, action: () => Promise<void>) => {
    setTask(name);
    setError('');
    try {
      await action();
    } catch (err) {
      setError(errorMessage(err));
    }
    try {
      await load();
    } catch (err) {
      setError(errorMessage(err));
    }
    setTask(null);
  }, [load]);

  useEffect(() => {
    run('load', async () => {});
  }, [run]);

  function handleUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return;
    run('upload', async () => {
      setResult(null);
      setResult(await importBankFile(currentUser, await file.text()));
      setFile(null);
      if (fileRef.current) fileRef.current.value = '';
    });
  }

  function edit(id: number, change: Edits) {
    setEdits((current) => ({ ...current, [id]: { ...current[id], ...change } }));
  }

  const rows = (drafts ?? []).map((draft) => {
    const changed = edits[draft.id] ?? {};
    return {
      draft,
      selected: draft.canAdd && (changed.selected ?? draft.suggested),
      choices: {
        description: changed.description ?? draft.description,
        notes: changed.notes ?? '',
        split: changed.split ?? { ...EVEN_SPLIT, user1Percent: draft.splitUser1Percent },
      },
    };
  });
  const selected = rows.filter((row) => row.selected);
  const unselected = rows.filter((row) => !row.selected);
  const missingName = selected.some((row) => !row.choices.description.trim());
  const badOffset = selected.some((row) => splitError(row.draft.amountCents, row.choices.split) !== '');

  return (
    <>
      <form className="import-section" onSubmit={handleUpload}>
        <h3>Import from your bank</h3>
        <p className="import-hint">
          Upload a CSV export from Chase, Bank of America or a Capital One card, and the app works out which it is. Lines wait here as your drafts until you add them to the sheet.
        </p>
        <div className="import-upload">
          <input
            ref={fileRef}
            type="file"
            aria-label="CSV file"
            accept=".csv,text/csv"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
          <button type="submit" className="save-btn" disabled={busy || !file}>
            <BusyLabel busy={task === 'upload'} message="Importing…">Import</BusyLabel>
          </button>
        </div>
        {error && <div className="form-error" role="alert">{error}</div>}
        {result && (
          <div className="import-result" role="status">
            <span>
              {plural(result.imported, 'new line')} from {result.account}.
              {result.alreadyImported > 0 && ` ${result.alreadyImported} already imported.`}
              {result.pending > 0 && ` ${result.pending} still pending, so left out.`}
            </span>
            {result.imported > 0 && (
              <button
                type="button"
                className="cancel-btn"
                disabled={busy}
                onClick={() => run('undo', async () => {
                  await undoImport(currentUser, result.importId);
                  setResult(null);
                })}
              >
                <BusyLabel busy={task === 'undo'} message="Undoing…">Undo import</BusyLabel>
              </button>
            )}
          </div>
        )}
      </form>

      <section className="import-section">
        <h3>Your drafts{rows.length > 0 && ` (${rows.length})`}</h3>
        {rows.length === 0 ? (
          <p className="empty-list">
            <BusyLabel busy={task === 'load'} message="Loading drafts…">{drafts && 'Nothing to review'}</BusyLabel>
          </p>
        ) : (
          <>
            <p className="import-hint">Tick the shared expenses. They're added as paid by you. Ones you added before from the same merchant are already ticked.</p>
            <div className="import-actions">
              <button
                className="save-btn"
                disabled={busy || selected.length === 0 || missingName || badOffset}
                onClick={() => run('add', async () => {
                  await addDrafts(currentUser, selected.map(({ draft, choices }) => ({
                    id: draft.id,
                    description: choices.description,
                    notes: choices.notes,
                    ...splitToApi(draft.amountCents, choices.split),
                  })));
                  onAdded();
                })}
              >
                <BusyLabel busy={task === 'add'} message={`Adding ${plural(selected.length, 'expense')}…`}>
                  Add {plural(selected.length, 'ticked expense')}
                </BusyLabel>
              </button>
              <button
                className="cancel-btn"
                disabled={busy || unselected.length === 0}
                onClick={() => run('skip', () => skipDrafts(currentUser, unselected.map((row) => row.draft.id)))}
              >
                <BusyLabel busy={task === 'skip'} message={`Skipping ${unselected.length}…`}>
                  Skip {unselected.length} unticked
                </BusyLabel>
              </button>
            </div>
            {missingName && <div className="form-error">Every ticked expense needs a name.</div>}
            {badOffset && <div className="form-error">A ticked expense has offsets that need fixing.</div>}
            <ul className="import-list">
              {rows.map(({ draft, selected: isSelected, choices }) => (
                <li key={draft.id} className={isSelected ? 'selected' : draft.canAdd ? '' : 'received'}>
                  <label className="import-line">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      disabled={!draft.canAdd}
                      onChange={(e) => edit(draft.id, { selected: e.target.checked })}
                    />
                    <span className="import-line-text">
                      <span className="item-description">{choices.description || draft.rawDescription}</span>
                      <span className="notes">{formatDate(draft.date)} · {draft.account} · {draft.rawDescription}</span>
                      {draftNotes(draft).map((note) => <span key={note} className="import-note">{note}</span>)}
                    </span>
                    <span className="item-amount">{formatAmount(draft.amountCents)}</span>
                    {!draft.canAdd && (
                      <span className="import-tooltip">This is money received, so it can't be added as an expense.</span>
                    )}
                  </label>
                  {isSelected && (
                    <ChoicesForm
                      draft={draft}
                      choices={choices}
                      onChange={(change) => edit(draft.id, change)}
                      user1Name={user1Name}
                      user2Name={user2Name}
                    />
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      {skipped.length > 0 && (
        <section className="import-section import-skipped">
          <button className="cancel-btn" onClick={() => setShowSkipped(!showSkipped)}>
            {showSkipped ? 'Hide' : 'Show'} skipped and removed ({skipped.length})
          </button>
          {showSkipped && (
            <button
              className="cancel-btn"
              disabled={busy}
              onClick={() => run('restore', () => restoreSkipped(currentUser, skipped.map((line) => line.id)))}
            >
              <BusyLabel busy={task === 'restore'} message="Moving…">Move all to drafts</BusyLabel>
            </button>
          )}
          {showSkipped && (
            <ul className="import-list">
              {skipped.map((line) => (
                <li key={line.id} className="import-line">
                  <span className="import-line-text">
                    <span>{line.rawDescription}</span>
                    <span className="notes">{formatDate(line.date)} · {line.account}</span>
                  </span>
                  <span className="item-amount">{formatAmount(line.amountCents)}</span>
                  <button
                    className="cancel-btn"
                    disabled={busy}
                    onClick={() => run(line.id, () => restoreSkipped(currentUser, [line.id]))}
                  >
                    <BusyLabel busy={task === line.id} message="Moving…">Move to drafts</BusyLabel>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </>
  );
}
