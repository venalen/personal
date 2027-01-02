# Matching game

A card-matching game for a folding phone, solo or for two players sharing it, installable to the Home Screen and playable offline. React and TypeScript, no other runtime dependencies.

    npm install
    npm test            # rules, modes, saves, layout and history
    npm run typecheck
    npm run build       # writes the static site to dist/
    npm start           # builds, then serves it at http://127.0.0.1:8000

Needs Node 22.18 or later, which runs the TypeScript files directly.

- `src/name.ts`: the game's name, in one place. Nothing else depends on it, so renaming keeps saved games.
- `src/game.ts`: the rules, including each mode's. No UI or browser code.
- `src/daily.ts`: the daily board and streak. The date alone decides the board, so changing how it is dealt changes everyone's puzzle.
- `src/layout.ts`: where the cards and buttons go on a given screen.
- `src/useScreen.ts`: the page's size and safe areas, including the iPhone Duo's clock column.
- `src/save.ts`, `src/history.ts`: each mode's current game, settings and finished games, in this browser's `localStorage`.
- `src/backup.ts`, `src/useBackup.ts`: the second copy of finished games and the streak, kept by [matching-game-api](../matching-game-api/). Its address is in `build.mjs`. To try it locally, run `npm run dev` there, and `API_URL=http://127.0.0.1:3000 npm start` here.
- `src/sw.js`: the service worker that keeps the game on the phone. `build.mjs` fills in its file list and version.
- `src/App.tsx`: the board, menu and dialogs.
- `src/themes.ts`: colour themes.
- `icons/`: `icon.svg` is the source. Export it to the three PNG sizes after changing it.

## Hosting

GitHub Pages serves the game at https://venalen.github.io/personal/matching-game/. `.github/workflows/pages.yml` publishes it, with the rest of `site/`, whenever a change to this folder reaches `master`. The repository's Pages source has to be set to GitHub Actions (Settings > Pages).

`dist/` is plain files with relative paths, so any other static HTTPS host works too.

Open the page in Safari, then Share > Add to Home Screen. Open it once from the icon while online before relying on it offline. Updates download in the background and appear the next time the game is opened.

iOS reads the full-screen setting (`apple-mobile-web-app-status-bar-style`) only when the icon is added, so changing it means deleting the icon and adding it again, which also deletes that app's saves.

Saves belong to the site's address and to the Home Screen app. Changing host, or deleting the icon, starts again with an empty history, unless scores were backed up: Past games > Turn on automatic backup brings them back.
