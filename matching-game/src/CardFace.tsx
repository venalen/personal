import React from 'react'
import { traits, type Card } from './game.ts'
import type { Theme } from './themes.ts'

// Drawn in a 60 by 90 box.
const PATHS = [
  'M30 4 55 45 30 86 5 45Z',
  'M30 5a23 23 0 0 1 23 23V62a23 23 0 0 1-46 0V28A23 23 0 0 1 30 5Z',
  'M7 18C7 7.9 16 4.5 27 4.5C43 4.5 54 13.5 54 28.1C54 40.5 42 43.9 42 54C42 61.9 53 64.1 53 72C53 82.1 44 85.5 33 85.5C17 85.5 6 76.5 6 61.9C6 49.5 18 46.1 18 36C18 28.1 7 25.9 7 18Z',
]
// Diagonal lines across the whole box; each shape clips them to itself.
const HATCH = Array.from({ length: 12 }, (_, i) => `M${i * 14 - 84} 92l94-94`).join('')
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
        <svg key={i} viewBox="0 0 60 90">
          {fill === 0 && <path d={path} fill="currentColor" />}
          {fill === 1 && <path d={HATCH} stroke="currentColor" strokeWidth="3.6" clipPath={`url(#inside-${shape})`} />}
          <path d={path} fill="none" stroke="currentColor" strokeWidth="6" strokeLinejoin="round" />
        </svg>
      ))}
    </span>
  )
}
