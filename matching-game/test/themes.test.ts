import test from 'node:test'
import assert from 'node:assert/strict'
import { resolveTheme, THEMES } from '../src/themes.ts'

test('saved themes that were removed still open', () => {
  assert.equal(resolveTheme('auto').id, 'paper')
  assert.equal(resolveTheme('clear').id, 'plain')
  for (const t of THEMES) assert.equal(resolveTheme(t.id), t)
})
