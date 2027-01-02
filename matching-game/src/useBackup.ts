import { useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react'
import type { Streak } from './daily.ts'
import type { Finish } from './history.ts'
import { BackupError, isPending, loadBackup, restoreGames, sameStreak, signIn, storeBackup, sync, type Backup, type Scores } from './backup.ts'

const RETRY_MS = [3000, 10_000, 30_000]
const HOUR = 60 * 60 * 1000

/** Backs up when the game opens, when a game ends or is deleted, and when the
    connection or the app comes back. The server keeps the first copy of a game it
    gets, so one that can still change is left out: `open` is its ID. */
export function useBackup({ history: all, open, streak, setHistory, setStreak }: {
  history: Finish[]; open: string | null; streak: Streak; setHistory: Dispatch<SetStateAction<Finish[]>>; setStreak: Dispatch<SetStateAction<Streak>>
}) {
  const history = useMemo(() => all.filter(g => g.id !== open), [all, open])
  const [backup, setBackup] = useState(loadBackup)
  const [failed, setFailed] = useState(false)
  /** What the server had after the last backup since opening. */
  const [server, setServer] = useState<Scores | null>(null)
  const now = useRef({ backup, history, streak, server })
  now.current = { backup, history, streak, server }

  const change = (part: Partial<Backup>) => {
    const next = { ...now.current.backup, ...part }
    now.current.backup = next
    storeBackup(next)
    setBackup(next)
  }

  const busy = useRef(false)
  const retry = useRef<{ id?: ReturnType<typeof setTimeout>; count: number }>({ count: 0 })
  const run = async () => {
    const { backup: { token, deleted }, history, streak } = now.current
    if (!token || busy.current || !navigator.onLine) return
    busy.current = true
    clearTimeout(retry.current.id)
    try {
      const answer = await sync({ games: history, deleted, streak }, token)
      change({ at: Date.now(), deleted: now.current.backup.deleted.filter(id => !deleted.includes(id)) })
      const waiting = now.current.backup.deleted
      setHistory(games => restoreGames(games, waiting, answer))
      // If a Daily ended meanwhile, keep that: the next backup joins them.
      setStreak(s => sameStreak(s, streak) ? answer.streak : s)
      setServer(answer)
      setFailed(false)
      retry.current.count = 0
    } catch (err) {
      setFailed(true)
      if (err instanceof BackupError && err.status === 401) change({ token: null })
      else if (retry.current.count < RETRY_MS.length) retry.current.id = setTimeout(run, RETRY_MS[retry.current.count++])
    } finally {
      busy.current = false
    }
  }

  const pending = isPending({ games: history, deleted: backup.deleted, streak }, server)
  // Also after each answer, for anything that changed while it was on its way.
  useEffect(() => { if (pending) { retry.current.count = 0; run() } }, [backup.token, history, streak, backup.deleted, server])

  useEffect(() => {
    const back = () => {
      if (document.hidden) return
      const { backup, history, streak, server } = now.current
      if (Date.now() - (backup.at ?? 0) < HOUR && !isPending({ games: history, deleted: backup.deleted, streak }, server)) return
      retry.current.count = 0
      run()
    }
    window.addEventListener('online', back)
    document.addEventListener('visibilitychange', back)
    return () => {
      clearTimeout(retry.current.id)
      window.removeEventListener('online', back)
      document.removeEventListener('visibilitychange', back)
    }
  }, [])

  return {
    on: backup.token !== null, at: backup.at, pending, failed,
    signIn: async (passphrase: string) => change({ token: await signIn(passphrase) }),
    /** Call with the games being deleted, so a backup can't bring them back. */
    forget: (ids: string[]) => change({ deleted: [...now.current.backup.deleted, ...ids] }),
  }
}
export type BackupState = ReturnType<typeof useBackup>
