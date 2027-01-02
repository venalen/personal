import React from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App.tsx'
import { load } from './save.ts'

createRoot(document.getElementById('root')!).render(<App saved={load()} />)

// Offline copy. The game still works online if this fails.
navigator.serviceWorker?.register('sw.js').catch(() => {})
// Ask the browser not to clear the saved game and history when space is low.
navigator.storage?.persist?.().catch(() => {})
