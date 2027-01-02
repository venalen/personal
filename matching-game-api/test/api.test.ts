import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import { Client } from 'pg'
import test, { after, type TestContext } from 'node:test'
import { createApp } from '../src/app.ts'
import { createAuth } from '../src/auth.ts'
import { openStore } from '../src/store.ts'

const PASSPHRASE = 'a long passphrase for tests'
const SITE = 'https://venalen.github.io'
const none = { games: [], deleted: [], streak: { count: 0, last: '' } }
const game = (id: string, extra = {}) => ({ id, at: 1_767_000_000_000, ms: 60_000, hints: 0, mode: 'classic', ...extra })

const SERVER = process.env.TEST_DATABASE_URL ?? 'postgresql://localhost/postgres'

const databases: string[] = []
async function run(sql: string) {
  const db = new Client(SERVER)
  await db.connect()
  await db.query(sql)
  await db.end()
}
after(async () => { for (const name of databases) await run(`DROP DATABASE IF EXISTS ${name}`) })

/** A database of its own for each test, so they can't affect each other. */
async function newDatabase() {
  const name = `scores_test_${process.pid}_${databases.length}`
  databases.push(name)
  await run(`CREATE DATABASE ${name}`)
  const url = new URL(SERVER)
  url.pathname = name
  return url.href
}

async function start(t: TestContext, { database = '', now = Date.now } = {}) {
  const store = await openStore(database || await newDatabase())
  const server = createApp({ auth: createAuth(PASSPHRASE, now), store, allowedOrigin: SITE })
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done))
  const stop = async () => {
    if (!server.listening) return
    server.closeAllConnections()
    await new Promise(done => server.close(done))
    await store.close()
  }
  t.after(stop)
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  const post = async (path: string, body: unknown, headers: Record<string, string> = {}) => {
    const res = await fetch(url + path, { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body), headers })
    return { status: res.status, body: await res.json() as any, headers: res.headers }
  }
  const signIn = (passphrase: unknown) => post('/session', { passphrase })
  const authorization = `Bearer ${(await signIn(PASSPHRASE)).body.token}`
  return { url, post, signIn, stop, authorization, sync: (body: unknown) => post('/sync', body, { authorization }) }
}

test('syncing adds games from every device and can be repeated', async t => {
  const { sync } = await start(t)
  const a = game('a'), b = game('b', { mode: 'two', scores: [3, 5] })
  await sync({ ...none, games: [a] })
  const both = await sync({ ...none, games: [b] })
  assert.equal(both.status, 200)
  assert.deepEqual(both.body, { ...none, games: [a, b] })
  assert.deepEqual((await sync(both.body)).body, both.body)
  assert.deepEqual((await sync(none)).body, both.body, 'a fresh install gets everything')
})

test('a deleted game stays deleted when an old copy turns up', async t => {
  const { sync } = await start(t)
  await sync({ ...none, games: [game('a'), game('b')] })
  const gone = { ...none, games: [game('b')], deleted: ['a'] }
  assert.deepEqual((await sync({ ...none, deleted: ['a'] })).body, gone)
  assert.deepEqual((await sync({ ...none, games: [game('a')] })).body, gone)
  const early = await sync({ ...none, games: [game('c')], deleted: ['c'] })
  assert.deepEqual(early.body.deleted, ['a', 'c'], 'deleted before it was ever backed up')
})

test('the streak joins the saved one', async t => {
  const { sync } = await start(t)
  await sync({ ...none, streak: { count: 12, last: '2027-01-01' } })
  assert.deepEqual((await sync({ ...none, streak: { count: 1, last: '2027-01-02' } })).body.streak, { count: 13, last: '2027-01-02' })
})

test('scores survive a restart', async t => {
  const database = await newDatabase()
  const first = await start(t, { database })
  const saved = (await first.sync({ games: [game('a')], deleted: ['b'], streak: { count: 2, last: '2027-01-02' } })).body
  await first.stop()
  const second = await start(t, { database })
  assert.deepEqual((await second.sync(none)).body, saved)
})

test('two devices syncing at once both get saved', async t => {
  const { sync } = await start(t)
  const ids = Array.from({ length: 10 }, (_, i) => `g${i}`)
  const answers = await Promise.all(ids.map(id => sync({ ...none, games: [game(id)] })))
  assert.ok(answers.every(a => a.status === 200))
  assert.deepEqual((await sync(none)).body.games.map((g: { id: string }) => g.id), ids)
})

test('a bad backup changes nothing', async t => {
  const { sync } = await start(t)
  const bad = [
    null, {}, { ...none, deleted: undefined }, { ...none, deleted: ['a b'] }, { ...none, streak: null },
    ...[null, {}, game(''), game('a', { at: 'now' }), game('a', { note: 'x'.repeat(2000) })].map(g => ({ ...none, games: [game('ok'), g] })),
  ]
  for (const body of bad) assert.equal((await sync(body)).status, 400, JSON.stringify(body)?.slice(0, 80))
  assert.equal((await sync('{')).status, 400)
  assert.deepEqual((await sync(none)).body, none)
})

test('nothing is readable without signing in', async t => {
  const { url, post } = await start(t)
  for (const headers of [{}, { authorization: 'Bearer' }, { authorization: `Bearer ${PASSPHRASE}` }]) {
    const res = await post('/sync', none, headers as Record<string, string>)
    assert.equal(res.status, 401)
    assert.deepEqual(Object.keys(res.body), ['error'])
  }
  assert.equal((await fetch(`${url}/sync`)).status, 404)
  assert.equal((await fetch(`${url}/health`)).status, 200)
})

test('wrong passphrases are limited, without signing devices out', async t => {
  let time = 1_000_000_000
  const { signIn, sync } = await start(t, { now: () => time })
  for (let i = 0; i < 20; i++) assert.equal((await signIn(i ? `guess ${i}` : undefined)).status, 401)
  assert.equal((await signIn(PASSPHRASE)).status, 429)
  assert.equal((await sync(none)).status, 200)
  time += 15 * 60 * 1000
  assert.equal((await signIn(PASSPHRASE)).status, 200)
})

test('a short or missing passphrase stops the server starting', () => {
  for (const p of [undefined, '', 'short']) assert.throws(() => createAuth(p), /APP_PASSPHRASE/)
  assert.ok(!createAuth(PASSPHRASE).isSignedIn(undefined))
})

test('only the game\'s site can call it from a browser', async t => {
  const { url, post, authorization } = await start(t)
  const ask = (origin: string) => fetch(`${url}/sync`, { method: 'OPTIONS', headers: { origin } })
  const ok = await ask(SITE)
  assert.equal(ok.status, 204)
  assert.equal(ok.headers.get('access-control-allow-origin'), SITE)
  assert.match(ok.headers.get('access-control-allow-headers')!, /Authorization/)
  const other = await ask('https://example.com')
  assert.equal(other.status, 403)
  assert.equal(other.headers.get('access-control-allow-origin'), null)
  assert.equal((await post('/sync', none, { authorization, origin: 'https://example.com' })).status, 403)
  const wrong = await post('/session', { passphrase: 'no' }, { origin: SITE })
  assert.equal(wrong.headers.get('access-control-allow-origin'), SITE, 'so the game can read the error')
})

test('oversized requests are refused', async t => {
  const { post, sync } = await start(t)
  assert.equal((await post('/session', { passphrase: 'x'.repeat(2000) })).status, 413)
  const many = Array.from({ length: 20_000 }, (_, i) => game(`1767000000000-${i}`))
  assert.equal((await sync({ ...none, games: many })).body.games.length, 20_000)
})
