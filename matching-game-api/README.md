# Matching game API

Keeps a second copy of the [matching game](../matching-game/)'s finished games and Daily streak, in case the phone loses them. Node and PostgreSQL, with `pg` as the only runtime dependency.

    createdb matching_game
    npm install
    npm test
    npm run typecheck
    npm run dev         # http://127.0.0.1:3000, for a game served by `npm start` in matching-game/

Needs Node 22.18 or later, which runs the TypeScript files directly, and PostgreSQL. Tests create and drop their own databases on `TEST_DATABASE_URL`, or the local server if that isn't set.

## API

`POST /session` takes `{ "passphrase" }` and returns `{ "token" }`. Send the token to `/sync` as `Authorization: Bearer <token>`. It doesn't expire, but changing the passphrase signs every device out.

`POST /sync` takes everything the device has, and returns everything after merging:

    { "games": [{ "id", "at", ... }], "deleted": ["id"], "streak": { "count", "last" } }

- Games merge by ID. Their other fields are stored as sent, so a new mode needs no change here.
- A deleted game's details are erased and its ID is kept, so an old copy can't bring it back.
- Streaks that touch or overlap are joined. Otherwise the later one wins.
- Repeating a request changes nothing.

## Variables

| Variable | Description |
|---|---|
| `APP_PASSPHRASE` | Required, at least 20 characters. `openssl rand -base64 24` makes a good one. |
| `DATABASE_URL` | Required. A Postgres database for this service alone. Tables are created when it starts. |
| `ALLOWED_ORIGIN` | The site that may call the API from a browser. Defaults to `https://venalen.github.io`. |

This repository is public, so never commit the passphrase.

## Setting up Railway

This is written for the Free plan, which allows one project, three services and one volume. So it runs in the expense tracker's project and shares its Postgres server, with a separate database and login that can't open the tracker's data.

1. Run `openssl rand -hex 24` twice, for a database password and a passphrase, and save both in a password manager.
2. Open `psql` with `railway connect Postgres` and run this, with the database password filled in. `railway` is the tracker's database. The tracker signs in as `postgres`, so the last line doesn't affect it.

   ```sql
   CREATE ROLE matching_game LOGIN PASSWORD '<database password>';
   CREATE DATABASE matching_game OWNER matching_game;
   REVOKE CONNECT ON DATABASE railway FROM PUBLIC;
   ```

3. In the same project, add a service from this repository, branch `master`. Deploys fail until step 5 is done.
4. In the service's **Settings**, set these. Railway finds the Dockerfile by itself, and no longer reads `railway.json` for new services.
   - **Root directory:** `/matching-game-api`
   - **Watch paths:** `/matching-game-api/**`, so other changes in this repository don't redeploy it
   - **Healthcheck path:** `/health`
5. Under **Variables**, add these, then deploy. Don't use the tracker's own `DATABASE_URL`: that login can read everything.

   ```
   APP_PASSPHRASE=<passphrase>
   DATABASE_URL=postgresql://matching_game:<database password>@${{Postgres.RAILWAY_PRIVATE_DOMAIN}}:5432/matching_game
   ```

6. Generate a domain under **Settings > Networking**. `/health` on it should answer `{"ok":true}`.

The Free plan's $5 of usage covers the whole project. If it runs out, the tracker stops too until the next billing cycle.
