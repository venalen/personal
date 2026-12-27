# Expense Tracker

A shared expense tracker for two people. Log transactions, record payments, and see who owes whom. Supports percentage-based and offset-based splits: an offset is paid by one person alone and the rest is split evenly, so +$5 on $20 is $12.50 and $7.50.

Built with React + Vite (client) and Express + PostgreSQL (server).

## Running locally

### With Docker (recommended)

```sh
cp .env.example .env   # first time only
docker compose up --build
```

This starts PostgreSQL and the app together. The database is created automatically. Access the app at `http://localhost:3000`.

To stop: `docker compose down` (add `-v` to also wipe the database volume).

### Without Docker

#### Prerequisites

- Node.js 22.18+
- PostgreSQL 16

#### Create the database

```sh
/opt/homebrew/opt/postgresql@16/bin/createdb expense_tracker
```

#### Install dependencies

```sh
npm install
```

#### Configure environment

Copy the example and fill in your values:

```sh
cp .env.example .env
```

| Variable | Description | Default |
|----------|-------------|---------|
| `DATABASE_URL` | PostgreSQL connection string | (required) |
| `APP_PASSPHRASE` | Shared passphrase for signing in. The server won't start without it. Use a long, unique one in production; changing it signs everyone out. | (required) |
| `USER1_NAME` | Display name for user1 | `User 1` |
| `USER2_NAME` | Display name for user2 | `User 2` |

#### Start the app

```sh
npm run dev
```

This starts the server on port 3000 and the client on port 5173 (or next available) via `concurrently`.

## Importing bank transactions

"Import from bank" reads CSV exports from Chase (card and checking), Bank of America (card and checking) and Capital One (card). Lines land in the drafts of whoever is signed in, and only count towards the balance once added.

- The bank and kind of account come from the file's columns. Lines the same person already imported from the same kind of account are left out, including ones that were skipped or whose expense was deleted. After an import, "Already imported" lists those lines and what became of each. Lines under "Skipped" can be moved back to drafts, or deleted to hide them. Deleted lines still count as imported.
- Someone's two accounts of the same kind count as one, so an identical purchase on both (same day, amount and description) is imported once if they come from separate files.
- Possible duplicates are flagged when an expense or payment has the same amount within 4 days.
- Drafts are separated by name only. Anyone with the passphrase can switch names and see them.
- The file itself isn't kept, but every line in it is stored in the database, including skipped ones.

To support another bank, add its columns to `FORMATS` in `server/src/bankCsv.ts`. This repository is public, so never commit a real export.

## Seed Data

Populate the database with sample transactions and payments across several months.

### With Docker

```sh
docker compose exec -T db psql -U postgres -d expense_tracker < server/src/seed.sql
```

### Without Docker

```sh
npm run seed --prefix server
```

The seed script truncates existing data first, so it's safe to re-run.

## Tests

```sh
npm test
```

Runs vitest against a `expense_tracker_test` database (created automatically by the pretest script). Covers sign-in, input validation, transaction/payment CRUD, balance calculation, and split logic. Then runs the client's split tests.

### TypeScript checks

```sh
cd client && npx tsc --noEmit
cd server && npx tsc --noEmit
```
