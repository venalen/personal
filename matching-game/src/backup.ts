// The second copy of finished games and the streak, kept by matching-game-api.
// The phone's own save always comes first: nothing here can stop a game.

import type { Streak } from './daily.ts'
import { isFinish, merge, type Finish } from './history.ts'

/** Filled in by build.mjs. */
declare global { const API_URL: string }

/** What is backed up. `deleted` is the games removed in Past games. */
export type Scores = { games: Finish[]; deleted: string[]; streak: Streak }

/** Kept apart from the save. `deleted` waits here until the server has it. */
export type Backup = { token: string | null; /** Last backup, epoch ms. */ at: number | null; deleted: string[] }
const KEY = 'matching-game.backup'

export function parseBackup(text: string | null): Backup {
  let raw: Partial<Backup> | null = null
  try { raw = JSON.parse(text ?? 'null') } catch { /* damaged */ }
  return {
    token: typeof raw?.token === 'string' ? raw.token : null,
    at: Number.isFinite(raw?.at) ? raw!.at! : null,
    deleted: Array.isArray(raw?.deleted) ? raw.deleted.filter(id => typeof id === 'string') : [],
  }
}
export function loadBackup(): Backup {
  try { return parseBackup(localStorage.getItem(KEY)) } catch { return parseBackup(null) }
}
export function storeBackup(backup: Backup) {
  try { localStorage.setItem(KEY, JSON.stringify(backup)) } catch { /* as in save.ts */ }
}

export const sameStreak = (a: Streak, b: Streak) => a.count === b.count && a.last === b.last

/** Whether the phone has anything the server didn't at the last backup. */
export function isPending(now: Scores, server: Scores | null) {
  if (!server) return true
  const known = new Set(server.games.map(g => g.id))
  return now.deleted.length > 0 || !sameStreak(now.streak, server.streak) || now.games.some(g => !known.has(g.id))
}

/** The phone's games after a backup. `deleted` is the phone's own list, which may have grown since it was sent. */
export function restoreGames(games: readonly Finish[], deleted: readonly string[], server: Scores): Finish[] {
  const gone = new Set([...server.deleted, ...deleted])
  return merge(games, server.games).filter(g => !gone.has(g.id))
}

/** A failure whose message can be shown. */
export class BackupError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

async function post(path: string, body: unknown, token?: string): Promise<any> {
  const res = await fetch(API_URL + path, {
    method: 'POST', body: JSON.stringify(body), signal: AbortSignal.timeout(20_000),
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
  })
  // While the server wakes up, Railway can answer in its place with a page.
  const answer = await res.json().catch(() => null)
  if (!res.ok || !answer) throw new BackupError(res.ok ? 502 : res.status, answer?.error ?? 'The backup server didn’t answer.')
  return answer
}

/** Tries again while the server wakes up. */
export async function signIn(passphrase: string, wait = 3000): Promise<string> {
  for (let tries = 3; ; tries--) {
    try {
      return (await post('/session', { passphrase })).token
    } catch (err) {
      const answered = err instanceof BackupError && err.status < 500
      if (answered || tries === 1) throw err
      await new Promise(done => setTimeout(done, wait))
    }
  }
}

export async function sync(scores: Scores, token: string): Promise<Scores> {
  const { games, deleted, streak } = await post('/sync', scores, token)
  // A newer version of the game on another device may have modes this one doesn't know.
  return { games: games.filter(isFinish), deleted, streak }
}
