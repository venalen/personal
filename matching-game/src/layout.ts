// Where each card goes for a given screen: one even grid, the same gap everywhere.

export type Insets = { top: number; right: number; bottom: number; left: number }
export type Screen = { w: number; h: number; insets: Insets }
export type Box = { x: number; y: number; w: number; h: number }
export type Layout = {
  /** Wide screens get 4 columns with a rail each side, tall ones 3 with a bar on top. */
  mode: 'wide' | 'tall'
  /** Where the buttons go: in the phone's clock column if it has one. */
  buttons: 'left' | 'right' | 'bottom'
  cards: Box[]
  gap: number
  /** Space kept clear of cards on each side. */
  edges: Insets
}

const clamp = (lo: number, x: number, hi: number) => Math.max(lo, Math.min(x, hi))

/** With two players, a tall screen gets a bar at each end, or one they share at the
    bottom when they sit side by side. A wide one already has room in its side rails. `spare` is extra room between the progress area and the cards. */
export function layout({ w, h, insets }: Screen, count: number, spare = 0, two: false | 'across' | 'beside' = false): Layout {
  const wide = w > h
  const cols = wide ? 4 : 3
  const rows = Math.max(12 / cols, Math.ceil(count / cols))
  const gap = clamp(6, Math.min(w, h) * 0.018, 12)
  const pad = clamp(8, h * 0.025, 18)
  const side = clamp(10, w * 0.03, 24)
  const roomy = w >= 600

  // An iPhone Duo puts the clock in a column down one side. Buttons fit below it.
  const column = Math.max(insets.left, insets.right) >= 60
  const clockLeft = insets.left > insets.right
  const buttons = wide || column ? (clockLeft ? 'left' : 'right') : 'bottom'
  // Cards may pass the bottom inset, but stay above the home indicator line in it.
  const foot = Math.max(pad, Math.min(insets.bottom, 16))

  const rail = clamp(60, w * 0.105, 112)
  const edges: Insets = wide
    ? { left: Math.max(insets.left, rail), right: Math.max(insets.right, rail), top: insets.top + pad, bottom: foot }
    : {
      left: Math.max(insets.left, side), right: Math.max(insets.right, side), top: insets.top + (roomy ? 64 : 56) + spare,
      bottom: buttons === 'bottom' ? insets.bottom + (roomy ? 76 : 64) : foot,
    }

  if (two && !wide) {
    const bar = clamp(66, h * 0.125, 112)
    if (two === 'across') edges.top = insets.top + bar
    edges.bottom = insets.bottom + bar
  }

  // The progress column is on the side without the buttons.
  if (wide) edges[clockLeft ? 'right' : 'left'] += spare

  const area = { x: edges.left, y: edges.top, w: w - edges.left - edges.right, h: h - edges.top - edges.bottom }
  const maxW = (area.w - gap * (cols - 1)) / cols
  const ch = Math.min((area.h - gap * (rows - 1)) / rows, maxW * 1.2)
  const cw = Math.min(maxW, ch * 1.75)
  const left = area.x + (area.w - cw * cols - gap * (cols - 1)) / 2
  const top = area.y + (area.h - ch * rows - gap * (rows - 1)) / 2
  const cards = Array.from({ length: count }, (_, i) => ({
    x: left + (i % cols) * (cw + gap), y: top + Math.floor(i / cols) * (ch + gap), w: cw, h: ch,
  }))
  return { mode: wide ? 'wide' : 'tall', buttons, cards, gap, edges }
}
