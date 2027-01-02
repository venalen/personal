// The game used to live at this address, and its service worker answered for
// every page below it. Browsers that still have that one fetch this file as its
// update, and this removes it. The game's own service worker clears the old files.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', event => event.waitUntil(self.registration.unregister()))
