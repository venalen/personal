import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import type { Auth } from './auth.ts'
import { isSync, type Store } from './store.ts'

const SESSION_LIMIT = 1024
const SYNC_LIMIT = 5 * 1024 * 1024

class HttpError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

async function readJson(req: IncomingMessage, limit: number): Promise<unknown> {
  const chunks: Buffer[] = []
  let size = 0
  // By default, stopping early would drop the connection before the error could be sent.
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length
    if (size > limit) throw new HttpError(413, 'Too much data')
    chunks.push(chunk)
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw new HttpError(400, 'Not valid JSON')
  }
}

export function createApp({ auth, store, allowedOrigin }: { auth: Auth; store: Store; allowedOrigin: string }) {
  async function handle(req: IncomingMessage, res: ServerResponse): Promise<unknown> {
    const route = `${req.method} ${req.url}`
    if (route === 'GET /health') return { ok: true }

    // Keeps other websites out. Scripts can send any origin, so the passphrase is the real protection.
    res.setHeader('Vary', 'Origin')
    const { origin } = req.headers
    if (origin !== undefined && origin !== allowedOrigin) throw new HttpError(403, 'Not allowed from this site')
    if (origin) res.setHeader('Access-Control-Allow-Origin', origin)

    if (req.method === 'OPTIONS') {
      res.setHeader('Access-Control-Allow-Methods', 'POST')
      res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type')
      res.setHeader('Access-Control-Max-Age', '86400')
      return undefined
    }
    if (route === 'POST /session') {
      const body = await readJson(req, SESSION_LIMIT) as { passphrase?: unknown } | null
      const result = auth.signIn(body?.passphrase)
      if (result === 'locked') throw new HttpError(429, 'Too many attempts. Try again in 15 minutes.')
      if (result === 'wrong') throw new HttpError(401, 'Wrong passphrase')
      return result
    }
    if (route === 'POST /sync') {
      // Before the body is read, so strangers can't send 5 MB.
      if (!auth.isSignedIn(req.headers.authorization)) throw new HttpError(401, 'Please enter the passphrase')
      const body = await readJson(req, SYNC_LIMIT)
      if (!isSync(body)) throw new HttpError(400, 'Not a valid backup')
      return store.sync(body)
    }
    throw new HttpError(404, 'Not found')
  }

  return createServer(async (req, res) => {
    let status = 200, body: unknown
    try {
      body = await handle(req, res)
      if (body === undefined) status = 204
    } catch (err) {
      if (req.errored) return // the phone went away mid-request
      if (!(err instanceof HttpError)) console.error('Request failed:', err)
      status = err instanceof HttpError ? err.status : 500
      body = { error: err instanceof HttpError ? err.message : 'Something went wrong' }
      // Part of the body may be unread, so this connection can't be used again.
      res.setHeader('Connection', 'close')
    }
    res.statusCode = status
    res.setHeader('Cache-Control', 'no-store')
    if (body === undefined) return void res.end()
    res.setHeader('Content-Type', 'application/json')
    res.end(JSON.stringify(body))
  })
}
