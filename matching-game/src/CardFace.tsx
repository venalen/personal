import React from 'react'
import { traits, type Card } from './game.ts'
import type { Theme } from './themes.ts'

// Drawn in a 60 by 80 box.
const PATHS = [
  'M30 4 55 40 30 76 5 40Z',
  'M30 5a23 23 0 0 1 23 23V52a23 23 0 0 1-46 0V28A23 23 0 0 1 30 5Z',
  'M18 6C38 0 56 14 50 32C47 42 44 48 52 60C60 74 50 78 42 74C22 80 4 66 10 48C13 38 16 32 8 20C0 6 10 2 18 6Z',
]
const SHAPES = ['diamond', 'oval', 'squiggle']
const FILLS = ['solid', 'half-filled', 'hollow']

export function describe(card: Card, theme: Theme) {
  const t = traits(card)
  return `${t.count + 1} ${FILLS[t.fill]} ${theme.names[t.color]} ${SHAPES[t.shape]}${t.count ? 's' : ''}`
}

/** One clip shared by every half-filled symbol. */
export const SharedDefs = () => (
  <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true">
    <clipPath id="lower-half"><rect x="0" y="41" width="60" height="40" /></clipPath>
  </svg>
)

export function Symbols({ card }: { card: Card }) {
  const { count, shape, color, fill } = traits(card)
  const path = PATHS[shape]
  return (
    <span className="symbols" style={{ color: `var(--c${color})` }} aria-hidden="true">
      {Array.from({ length: count + 1 }, (_, i) => (
        <svg key={i} viewBox="0 0 60 80">
          {fill < 2 && <path d={path} fill="currentColor" clipPath={fill === 1 ? 'url(#lower-half)' : undefined} />}
          <path d={path} fill="none" stroke="currentColor" strokeWidth="6" strokeLinejoin="round" />
        </svg>
      ))}
    </span>
  )
}
