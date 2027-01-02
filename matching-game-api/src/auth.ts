import { createHash, createHmac, scryptSync, timingSafeEqual } from 'node:crypto'

const MIN_LENGTH = 20
const MAX_FAILURES = 20
const WINDOW_MS = 15 * 60 * 1000

function safeEqual(a: string, b: string) {
  const digest = (s: string) => createHash('sha256').update(s).digest()
  return timingSafeEqual(digest(a), digest(b))
}

export function createAuth(passphrase: string | undefined, now = Date.now) {
  if (!passphrase || passphrase.length < MIN_LENGTH) {
    throw new Error(`APP_PASSPHRASE must be set to at least ${MIN_LENGTH} characters.`)
  }
  // The token comes from the passphrase, so changing it signs every device out.
  // scrypt makes guessing the passphrase from a leaked token expensive.
  const key = scryptSync(passphrase, 'matching-game-token', 32)
  const token = createHmac('sha256', key).update('v1').digest('base64url')
  let failures = 0, resetAt = 0

  return {
    /** The limit counts everyone together, so changing address doesn't get round it. */
    signIn(attempt: unknown): { token: string } | 'wrong' | 'locked' {
      if (now() >= resetAt) { failures = 0; resetAt = now() + WINDOW_MS }
      if (failures >= MAX_FAILURES) return 'locked'
      if (typeof attempt === 'string' && safeEqual(attempt, passphrase)) return { token }
      failures++
      return 'wrong'
    },
    isSignedIn: (header: string | undefined) => safeEqual(header ?? '', `Bearer ${token}`),
  }
}
export type Auth = ReturnType<typeof createAuth>
