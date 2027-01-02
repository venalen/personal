// Where each card goes for a given screen: one even grid, the same gap everywhere.

export type Insets = { top: number; right: number; bottom: number; left: number }
export type Screen = { w: number; h: number; insets: Insets }
export type Box = { x: number; y: number; w: number; h: number }
export type Layout = {
  mode: 'wide' | 'tall'
  cards: Box[]
  gap: number
  /** Width of each side rail (wide) or height of each bar (tall), with insets. */
  start: number
  end: number
}

const clamp = (lo: number, x: number, hi: number) => Math.max(lo, Math.min(x, hi))

export function layout({ w, h, insets }: Screen, count: number): Layout {
  const wide = w > h
  const cols = wide ? 4 : 3
  const rows = Math.max(12 / cols, Math.ceil(count / cols))
  const gap = clamp(6, Math.min(w, h) * 0.018, 12)
  const pad = clamp(8, h * 0.025, 18)

  // Controls sit in side rails when wide, in top and bottom bars when tall.
  const rail = Math.max(insets.left, insets.right) + clamp(60, w * 0.105, 112)
  const roomy = w >= 600
  const start = wide ? rail : insets.top + (roomy ? 64 : 56)
  const end = wide ? rail : insets.bottom + (roomy ? 76 : 64)
  const side = clamp(10, w * 0.03, 24)
  const area = wide
    ? { x: start, y: insets.top + pad, w: w - start - end, h: h - insets.top - insets.bottom - pad * 2 }
    : { x: side, y: start, w: w - side * 2, h: h - start - end }

  const maxW = (area.w - gap * (cols - 1)) / cols
  const ch = Math.min((area.h - gap * (rows - 1)) / rows, maxW * 1.2)
  const cw = Math.min(maxW, ch * 1.75)
  const left = area.x + (area.w - cw * cols - gap * (cols - 1)) / 2
  const top = area.y + (area.h - ch * rows - gap * (rows - 1)) / 2
  const cards = Array.from({ length: count }, (_, i) => ({
    x: left + (i % cols) * (cw + gap), y: top + Math.floor(i / cols) * (ch + gap), w: cw, h: ch,
  }))
  return { mode: wide ? 'wide' : 'tall', cards, gap, start, end }
}
