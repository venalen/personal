# Matching game API

Keeps a second copy of the [matching game](../matching-game/)'s finished games and Daily streak, in case the phone loses them. Node and SQLite, with no runtime dependencies.

    npm install
    npm test
    npm run typecheck
    npm run dev         # http://127.0.0.1:3000, for a game served by `npm start` in matching-game/

Needs Node 24.15 or later, which runs the TypeScript files directly.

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
| `RAILWAY_VOLUME_MOUNT_PATH` | Where `scores.db` goes. Railway sets it when a volume is attached. The server won't start without it or `DATA_DIR`. |
| `DATA_DIR` | The same, for running anywhere else. |
| `ALLOWED_ORIGIN` | The site that may call the API from a browser. Defaults to `https://venalen.github.io`. |

This repository is public, so never commit the passphrase.

## Setting up Railway

1. Create an empty project and add a service from this repository, branch `master`. Deploys fail until step 4 is done.
2. In the service's **Settings**, set the root directory to `/matching-game-api` and the config file path to `/matching-game-api/railway.json`. That file turns on sleeping when idle, and limits deploys to changes in this folder.
3. Right-click the project canvas, create a volume, connect it to the service and set its mount path to `/data`.
4. Add `APP_PASSPHRASE` under **Variables**, then deploy.
5. Generate a domain under **Settings > Networking**. `/health` on it should answer `{"ok":true}`.
6. Turn on weekly and monthly schedules in the volume's **Backups** tab.

To move elsewhere, copy `scores.db` and run the Dockerfile with `DATA_DIR` set.
