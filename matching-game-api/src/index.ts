import { createApp } from './app.ts'
import { createAuth } from './auth.ts'
import { openStore } from './store.ts'

const url = process.env.DATABASE_URL
if (!url) throw new Error('DATABASE_URL must be set.')
const auth = createAuth(process.env.APP_PASSPHRASE)

/** The database can be asleep too, and takes a moment to wake. */
async function connect(tries = 10) {
  for (;; tries--) {
    try {
      return await openStore(url!)
    } catch (err) {
      if (tries === 1) throw err
      console.log('Database not ready, trying again in 3 seconds:', err instanceof Error ? err.message : err)
      await new Promise(done => setTimeout(done, 3000))
    }
  }
}

const store = await connect()
const server = createApp({ auth, store, allowedOrigin: process.env.ALLOWED_ORIGIN ?? 'https://venalen.github.io' })
const port = Number(process.env.PORT ?? 3000)
server.listen(port, () => console.log(`Listening on port ${port}`))

// Railway sends this before replacing or sleeping the service.
process.on('SIGTERM', () => {
  server.close(async () => { await store.close(); process.exit(0) })
  server.closeIdleConnections()
})
