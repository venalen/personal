import { join } from 'node:path'
import { createApp } from './app.ts'
import { createAuth } from './auth.ts'
import { openStore } from './store.ts'

// Railway sets the first when a volume is attached. Without one, every deploy
// would erase the scores, so don't start.
const folder = process.env.RAILWAY_VOLUME_MOUNT_PATH ?? process.env.DATA_DIR
if (!folder) throw new Error('No place to keep scores. Attach a volume, or set DATA_DIR.')

const auth = createAuth(process.env.APP_PASSPHRASE)
const store = openStore(join(folder, 'scores.db'))
const server = createApp({ auth, store, allowedOrigin: process.env.ALLOWED_ORIGIN ?? 'https://venalen.github.io' })
const port = Number(process.env.PORT ?? 3000)
server.listen(port, () => console.log(`Listening on port ${port}`))

// Railway sends this before replacing or sleeping the service.
process.on('SIGTERM', () => {
  server.close(() => { store.close(); process.exit(0) })
  server.closeIdleConnections()
})
