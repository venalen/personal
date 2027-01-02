import test from 'node:test'
import assert from 'node:assert/strict'
import { layout } from '../src/layout.ts'

const none = { top: 0, right: 0, bottom: 0, left: 0 }
const clock = { top: 0, right: 62, bottom: 21, left: 0 }
// Safari sizes from webkit.org/blog/18486, plus the full inner display and
// shorter pages for when an app draws its own bar.
const screens: Record<string, [number, number, typeof none]> = {
  'open wide': [951, 585, none], 'open wide, full screen': [951, 669, clock], 'open wide, short': [951, 530, none],
  'open tall': [669, 867, none], 'open tall, full screen': [669, 951, { ...none, top: 50, bottom: 21 }], 'open tall, short': [669, 810, none],
  'closed wide': [594, 368, none], 'closed wide, short': [594, 320, none],
  'closed tall': [382, 580, none], 'closed tall, short': [382, 530, none], 'split view': [385, 571, none],
}
const near = (a: number, b: number) => Math.abs(a - b) < 0.01

for (const [name, [w, h, insets]] of Object.entries(screens))
  test(`${name}: cards fit, and every gap is the same`, () => {
    for (const count of [12, 15, 18, 21]) {
      const l = layout({ w, h, insets }, count)
      const cols = l.mode === 'wide' ? 4 : 3
      const at = (msg: string) => `${count} cards: ${msg}`
      assert.equal(l.cards.length, count)
      l.cards.forEach((c, i) => {
        assert.ok(c.x >= insets.left && c.x + c.w <= w - insets.right && c.y >= insets.top && c.y + c.h <= h - insets.bottom, at('on screen'))
        if (l.mode === 'wide') assert.ok(c.x >= l.start - 0.01 && c.x + c.w <= w - l.end + 0.01, at('clear of rails'))
        else assert.ok(c.y >= l.start - 0.01 && c.y + c.h <= h - l.end + 0.01, at('clear of bars'))
        if (count <= 15) assert.ok(c.w >= 44 && c.h >= 44, at(`tappable, got ${c.w}x${c.h}`))
        const right = l.cards[i + 1]
        const below = l.cards[i + cols]
        if (right && (i + 1) % cols) assert.ok(near(right.x - c.x - c.w, l.gap) && near(right.y, c.y), at('even across'))
        if (below) assert.ok(near(below.y - c.y - c.h, l.gap) && near(below.x, c.x), at('even down'))
      })
    }
  })
