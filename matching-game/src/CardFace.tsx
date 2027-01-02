import React from 'react'
import { traits, type Card } from './game.ts'
import type { Theme } from './themes.ts'

// Drawn in a 60 by 80 box.
const PATHS = [
  'M30 4 55 40 30 76 5 40Z',
  'M30 5a23 23 0 0 1 23 23V52a23 23 0 0 1-46 0V28A23 23 0 0 1 30 5Z',
  'M7 16C7 7 16 4 27 4C43 4 54 12 54 25C54 36 42 39 42 48C42 55 53 57 53 64C53 73 44 76 33 76C17 76 6 68 6 55C6 44 18 41 18 32C18 25 7 23 7 16Z',
]
// Diagonal lines across the whole box; each shape clips them to itself.
const HATCH = Array.from({ length: 11 }, (_, i) => `M${i * 14 - 74} 82l84-84`).join('')
const SHAPES = ['diamond', 'oval', 'squiggle']
const FILLS = ['solid', 'hatched', 'hollow']

export function describe(card: Card, theme: Theme) {
  const t = traits(card)
  return `${t.count + 1} ${FILLS[t.fill]} ${theme.names[t.color]} ${SHAPES[t.shape]}${t.count ? 's' : ''}`
}

/** One clip per shape, shared by every hatched symbol. */
export const SharedDefs = () => (
  <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true">
    {PATHS.map((d, i) => <clipPath key={i} id={`inside-${i}`}><path d={d} /></clipPath>)}
  </svg>
)

export function Symbols({ card }: { card: Card }) {
  const { count, shape, color, fill } = traits(card)
  const path = PATHS[shape]
  return (
    <span className="symbols" style={{ color: `var(--c${color})` }} aria-hidden="true">
      {Array.from({ length: count + 1 }, (_, i) => (
        <svg key={i} viewBox="0 0 60 80">
          {fill === 0 && <path d={path} fill="currentColor" />}
          {fill === 1 && <path d={HATCH} stroke="currentColor" strokeWidth="3.6" clipPath={`url(#inside-${shape})`} />}
          <path d={path} fill="none" stroke="currentColor" strokeWidth="6" strokeLinejoin="round" />
        </svg>
      ))}
    </span>
  )
}
