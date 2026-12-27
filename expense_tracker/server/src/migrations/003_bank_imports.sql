CREATE TABLE bank_imports (
  id          SERIAL PRIMARY KEY,
  imported_by TEXT NOT NULL CHECK (imported_by IN ('user1', 'user2')),
  created_at  TIMESTAMP DEFAULT NOW()
);

-- One row per line of a bank export. Rows stay after they are added or skipped,
-- which is how a later export recognises them.
CREATE TABLE import_lines (
  id              SERIAL PRIMARY KEY,
  import_id       INTEGER NOT NULL REFERENCES bank_imports(id) ON DELETE CASCADE,
  imported_by     TEXT NOT NULL CHECK (imported_by IN ('user1', 'user2')),
  format          TEXT NOT NULL, -- which bank and kind of account, such as chase-card
  date            DATE NOT NULL,
  amount_cents    INTEGER NOT NULL, -- positive is money spent, negative is money received
  raw_description TEXT NOT NULL,
  merchant_key    TEXT NOT NULL,
  fingerprint     TEXT NOT NULL,
  occurrence      INTEGER NOT NULL, -- tells apart identical lines in one export
  status          TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'added', 'skipped')),
  transaction_id  INTEGER REFERENCES transactions(id) ON DELETE SET NULL,
  decided_at      TIMESTAMP,
  UNIQUE (imported_by, format, fingerprint, occurrence)
);
CREATE INDEX idx_import_lines_merchant ON import_lines (imported_by, merchant_key);
CREATE INDEX idx_import_lines_transaction ON import_lines (transaction_id);
