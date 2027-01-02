import { readdirSync, readFileSync } from 'node:fs'
import { Pool, type PoolClient } from 'pg'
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

/** Connects, and applies each numbered file in migrations/ once. */
export async function openStore(url: string) {
  // Idle connections close after 10 seconds, so the service can sleep.
  const pool = new Pool({ connectionString: url, max: 2, connectionTimeoutMillis: 10_000 })
  // Without a listener, a dropped idle connection would stop the server. The pool replaces it.
  pool.on('error', err => console.error('Idle database connection failed:', err))

  async function transaction<T>(work: (db: PoolClient) => Promise<T>): Promise<T> {
    const db = await pool.connect()
    try {
      await db.query('BEGIN')
      const result = await work(db)
      await db.query('COMMIT')
      db.release()
      return result
    } catch (err) {
      db.release(true) // closing the connection rolls back
      throw err
    }
  }

  const folder = new URL('../migrations/', import.meta.url)
  const migrate = () => transaction(async db => {
    await db.query('CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY)')
    const { rows } = await db.query<{ version: number }>('SELECT version FROM schema_migrations')
    for (const file of readdirSync(folder).filter(f => f.endsWith('.sql')).sort()) {
      const version = parseInt(file, 10)
      if (rows.some(r => r.version === version)) continue
      await db.query(readFileSync(new URL(file, folder), 'utf8'))
      await db.query('INSERT INTO schema_migrations (version) VALUES ($1)', [version])
    }
  })
  try {
    await migrate()
  } catch (err) {
    await pool.end()
    throw err
  }

  return {
    /** Adds what the phone has to what is stored, and returns everything. Safe to repeat. */
    sync: (sent: Sync): Promise<Sync> => transaction(async db => {
      // Locks the row first, so two devices syncing at once take turns.
      const saved = await db.query<Streak>('SELECT count, last FROM streak FOR UPDATE')
      const streak = joinStreaks(saved.rows[0]!, sent.streak)
      await db.query('UPDATE streak SET count = $1, last = $2', [streak.count, streak.last])
      await db.query(`INSERT INTO games (id, data) SELECT game->>'id', game FROM jsonb_array_elements($1::jsonb) AS game
        ON CONFLICT DO NOTHING`, [JSON.stringify(sent.games)])
      await db.query(`INSERT INTO games (id, data) SELECT DISTINCT unnest($1::text[]), NULL::jsonb
        ON CONFLICT (id) DO UPDATE SET data = NULL`, [sent.deleted])
      const { rows } = await db.query<{ id: string; data: Game | null }>('SELECT id, data FROM games ORDER BY id')
      return {
        games: rows.flatMap(r => r.data ?? []),
        deleted: rows.filter(r => r.data === null).map(r => r.id),
        streak,
      }
    }),
    close: () => pool.end(),
  }
}
export type Store = Awaited<ReturnType<typeof openStore>>
