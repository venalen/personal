import test from 'node:test'
import assert from 'node:assert/strict'
import { BackupError, isPending, parseBackup, restoreGames, signIn, sync, type Scores } from '../src/backup.ts'

const f = (id: string, at = 1) => ({ id, at, ms: 1000, hints: 0 })
const scores = (part: Partial<Scores> = {}): Scores => ({ games: [], deleted: [], streak: { count: 0, last: '' }, ...part })

test('a damaged backup record starts again', () => {
  for (const text of [null, '{', 'null', '3', '{"token":1,"at":"x","deleted":{}}'])
    assert.deepEqual(parseBackup(text), { token: null, at: null, deleted: [] })
  const good = { token: 't', at: 5, deleted: ['a'] }
  assert.deepEqual(parseBackup(JSON.stringify(good)), good)
})

test('only changes the server lacks need a backup', () => {
  const server = scores({ games: [f('a'), f('b')], streak: { count: 2, last: '2027-01-02' } })
  const same = { ...server, games: [f('a')] }
  assert.ok(isPending(same, null), 'the first time since opening')
  assert.ok(!isPending(same, server))
  assert.ok(isPending({ ...same, games: [f('c')] }, server))
  assert.ok(isPending({ ...same, deleted: ['a'] }, server))
  assert.ok(isPending({ ...same, streak: { count: 3, last: '2027-01-03' } }, server))
})

test('restoring adds missing games and leaves deleted ones out', () => {
  const server = scores({ games: [f('a', 1), f('b', 2), f('just-deleted', 3)], deleted: ['gone'] })
  const games = restoreGames([f('new', 4), f('b', 2), f('gone', 1)], ['just-deleted'], server)
  assert.deepEqual(games.map(g => g.id), ['new', 'b', 'a'])
})

test('requests', async t => {
  Object.assign(globalThis, { API_URL: 'https://api.test' })
  let answers: (() => Response | Promise<Response>)[] = []
  const mock = t.mock.method(globalThis, 'fetch', async () => answers.shift()!()).mock
  const json = (status: number, body: unknown) => () => Response.json(body, { status })
  const asleep = () => new Response('<h1>Bad gateway</h1>', { status: 502 })
  const offline = () => Promise.reject(new TypeError('Failed to fetch'))

  answers = [asleep, offline, json(200, { token: 't' })]
  assert.equal(await signIn('p', 0), 't', 'waits for the server to wake')

  answers = [json(401, { error: 'Wrong passphrase' })]
  await assert.rejects(signIn('p', 0), { status: 401, message: 'Wrong passphrase' })
  assert.equal(answers.length, 0)

  answers = [asleep, asleep, asleep]
  await assert.rejects(signIn('p', 0), BackupError)

  answers = [json(200, scores({ games: [f('a'), { ...f('b'), mode: 'from-the-future' as 'classic' }] }))]
  assert.deepEqual((await sync(scores(), 't')).games, [f('a')], 'skips modes it does not know')
  assert.equal((mock.calls.at(-1)!.arguments as unknown as [string, RequestInit])[1].headers!['Authorization' as never], 'Bearer t')

  answers = [() => new Response('<h1>Hello</h1>')]
  await assert.rejects(sync(scores(), 't'), BackupError)
})
