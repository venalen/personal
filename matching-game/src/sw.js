// Keeps a copy of the whole game on the phone. build.mjs fills in the values.
const PREFIX = 'matching-game-'
const CACHE = PREFIX + '%VERSION%'
const FILES = %FILES%

self.addEventListener('install', event => {
  self.skipWaiting()
  // 'reload' skips the browser's HTTP cache, which could hand back an old build.
  event.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))))
})

self.addEventListener('activate', event => {
  // Other sites can share this origin, so only this game's old copies go.
  event.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith(PREFIX) && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()))
})

// Saved copy first, so it opens instantly with or without a connection. A new
// build downloads in the background and shows the next time the game opens.
self.addEventListener('fetch', event => {
  const { request } = event
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return
  event.respondWith(caches.open(CACHE)
    .then(c => c.match(request.mode === 'navigate' ? './' : request, { ignoreSearch: true }))
    .then(hit => hit ?? fetch(request)))
})
