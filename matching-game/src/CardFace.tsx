import React from 'react'
import { traits, type Card } from './game.ts'
import type { Theme } from './themes.ts'

// Drawn in a 60 by 80 box.
const PATHS = [
  'M30 4 55 40 30 76 5 40Z',
  'M30 5a23 23 0 0 1 23 23V52a23 23 0 0 1-46 0V28A23 23 0 0 1 30 5Z',
  // A ribbon 20 wide that follows one full sine wave.
  'M27.3 18.5C26.8 19.2 26.2 20.3 26.0 20.9C25.8 21.5 25.7 21.0 26.3 21.9C26.9 22.7 27.9 24.4 29.6 26.1C31.3 27.9 34.0 30.1 36.5 32.4C39.0 34.7 42.2 37.1 44.7 39.9C47.2 42.7 50.2 45.7 51.7 49.4C53.2 53.1 54.3 58.1 53.8 62.2C53.3 66.2 51.2 70.2 48.7 73.5A10 10 0 0 1 32.7 61.5C33.2 60.8 33.8 59.7 34.0 59.1C34.2 58.5 34.3 59.0 33.7 58.1C33.1 57.3 32.1 55.6 30.4 53.9C28.7 52.1 26.0 49.9 23.5 47.6C21.0 45.3 17.8 42.9 15.3 40.1C12.8 37.3 9.8 34.3 8.3 30.6C6.8 26.9 5.7 21.9 6.2 17.8C6.7 13.8 8.8 9.8 11.3 6.5A10 10 0 0 1 27.3 18.5Z',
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
