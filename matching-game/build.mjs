// Writes a static site to dist/. The page is one file with React, the styles and
// the game inlined, so an update can never mix old and new parts.
import { build } from 'esbuild'
import { createHash } from 'node:crypto'
import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { DESCRIPTION, NAME } from './src/name.ts'

// The score backup's address. Empty leaves backups out of the game.
const API_URL = process.env.API_URL ?? 'https://matching-game-production.up.railway.app'

const bundle = entry => build({
  entryPoints: [entry], bundle: true, write: false, minify: true, format: 'iife', target: 'safari17',
  charset: 'utf8', legalComments: 'none', define: { 'process.env.NODE_ENV': '"production"', API_URL: JSON.stringify(API_URL) },
}).then(r => r.outputFiles[0].text)

const fill = (text, values) => text.replace(/%(\w+)%/g, (all, key) => values[key] ?? all)
const [html, css, sw, app] = await Promise.all([
  readFile('src/index.html', 'utf8'), readFile('src/style.css', 'utf8'), readFile('src/sw.js', 'utf8'), bundle('src/main.tsx'),
])

await rm('dist', { recursive: true, force: true })
await mkdir('dist')
await cp('icons', 'dist/icons', { recursive: true, filter: f => !f.endsWith('.svg') })
await writeFile('dist/index.html', fill(html, { NAME, DESCRIPTION, CSS: css, JS: app.replaceAll('</script', '<\\/script') }))
await writeFile('dist/manifest.webmanifest', JSON.stringify({
  name: NAME, short_name: NAME, description: DESCRIPTION,
  start_url: './', scope: './', display: 'standalone',
  background_color: '#e6d8bd', theme_color: '#e6d8bd',
  icons: [192, 512].map(n => ({ src: `icons/${n}.png`, sizes: `${n}x${n}`, type: 'image/png', purpose: 'any maskable' })),
}, null, 2))

// Every built file is kept for offline use. Any change to one changes VERSION,
// which is what makes phones fetch the new build.
const files = ['index.html', 'manifest.webmanifest', ...(await readdir('dist/icons')).sort().map(f => `icons/${f}`)]
const hash = createHash('sha256')
for (const f of files) hash.update(f).update(await readFile(`dist/${f}`))
await writeFile('dist/sw.js', fill(sw, {
  VERSION: hash.digest('hex').slice(0, 12),
  FILES: JSON.stringify(files.map(f => f === 'index.html' ? './' : f)),
}))
