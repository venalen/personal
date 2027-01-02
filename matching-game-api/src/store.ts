import { readdirSync, readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { isStreak, joinStreaks, type Streak } from './streak.ts'

/** A finished game. Only the ID and date are checked, so a new mode needs no change here. */
export type Game = { id: string; at: number; [field: string]: unknown }
export type Sync = { games: Game[]; deleted: string[]; streak: Streak }

const MAX_GAME_CHARS = 2000
const isId = (x: unknown): x is string => typeof x === 'string' && /^[\w-]{1,64}$/.test(x)

function isGame(x: unknown): x is Game {
  const g = x as Game | null
  return !!g && isId(g.id) && Number.isFinite(g.at) && g.at >= 0 && JSON.stringify(g).length <= MAX_GAME_CHARS
}

export function isSync(x: unknown): x is Sync {
  const s = x as Sync | null
  return !!s && Array.isArray(s.games) && s.games.every(isGame)
    && Array.isArray(s.deleted) && s.deleted.every(isId) && isStreak(s.streak)
}

export function openStore(path: string) {
  const db = new DatabaseSync(path)

  function transaction<T>(work: () => T): T {
    db.exec('BEGIN IMMEDIATE')
    try {
      const result = work()
      db.exec('COMMIT')
      return result
    } catch (err) {
      db.exec('ROLLBACK')
      throw err
    }
  }

  // Applies each numbered file in migrations/ once. user_version is the last one applied.
  const folder = new URL('../migrations/', import.meta.url)
  for (const file of readdirSync(folder).filter(f => f.endsWith('.sql')).sort()) {
    const version = parseInt(file, 10)
    const { user_version: applied } = db.prepare('PRAGMA user_version').get() as { user_version: number }
    if (version <= applied) continue
    transaction(() => {
      db.exec(readFileSync(new URL(file, folder), 'utf8'))
      db.exec(`PRAGMA user_version = ${version}`)
    })
  }

  const addGame = db.prepare('INSERT INTO games (id, data) VALUES (?, ?) ON CONFLICT DO NOTHING')
  const deleteGame = db.prepare('INSERT INTO games (id, data) VALUES (?, NULL) ON CONFLICT DO UPDATE SET data = NULL')
  const allGames = db.prepare('SELECT id, data FROM games')
  const getStreak = db.prepare('SELECT count, last FROM streak')
  const setStreak = db.prepare('UPDATE streak SET count = ?, last = ?')

  return {
    /** Adds what the phone has to what is stored, and returns everything. Safe to repeat. */
    sync(sent: Sync): Sync {
      return transaction(() => {
        for (const game of sent.games) addGame.run(game.id, JSON.stringify(game))
        for (const id of sent.deleted) deleteGame.run(id)
        const { count, last } = getStreak.get() as Streak
        const streak = joinStreaks({ count, last }, sent.streak)
        setStreak.run(streak.count, streak.last)

        const games: Game[] = [], deleted: string[] = []
        for (const row of allGames.all() as { id: string; data: string | null }[]) {
          if (row.data === null) deleted.push(row.id)
          else games.push(JSON.parse(row.data))
        }
        return { games, deleted, streak }
      })
    },
    close: () => db.close(),
  }
}
export type Store = ReturnType<typeof openStore>
