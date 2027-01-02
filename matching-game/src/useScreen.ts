import { useEffect, useState } from 'react'
import type { Screen } from './layout.ts'

/** The clock column's width on an iPhone Duo. */
const COLUMN = 84

/** Measures one element that fills the page, so the size and insets always agree. */
function measure(probe: HTMLElement): Screen {
  const css = getComputedStyle(probe)
  const w = probe.offsetWidth
  const h = probe.offsetHeight
  const insets = {
    top: parseFloat(css.paddingTop) || 0, right: parseFloat(css.paddingRight) || 0,
    bottom: parseFloat(css.paddingBottom) || 0, left: parseFloat(css.paddingLeft) || 0,
  }
  // Some iOS versions draw the clock over a closed Duo's page without reporting
  // it. At the closed screen's full size (461 to 466 by 678), allow for it.
  const closedDuo = Math.abs(Math.min(w, h) - 463) < 8 && Math.abs(Math.max(w, h) - 678) < 8
  if (closedDuo && !insets.left && !insets.right) insets.right = COLUMN
  return { w, h, insets }
}

/** The page's size and safe areas, kept current as the phone moves. */
export function useScreen(): Screen {
  const [probe] = useState(() => {
    const el = document.createElement('div')
    el.id = 'inset-probe'
    document.body.append(el)
    return el
  })
  const [screen, setScreen] = useState(() => measure(probe))
  useEffect(() => {
    const update = () => setScreen(old => {
      const now = measure(probe)
      return JSON.stringify(now) === JSON.stringify(old) ? old : now
    })
    // iOS can settle the size or the insets after its resize event, or with no
    // event at all. One observer sees the outer size, the other the insets too.
    const size = new ResizeObserver(update)
    size.observe(probe, { box: 'border-box' })
    const inner = new ResizeObserver(update)
    inner.observe(probe)
    window.addEventListener('resize', update)
    window.addEventListener('pageshow', update)
    document.addEventListener('visibilitychange', update)
    update()
    return () => {
      size.disconnect()
      inner.disconnect()
      window.removeEventListener('resize', update)
      window.removeEventListener('pageshow', update)
      document.removeEventListener('visibilitychange', update)
    }
  }, [probe])
  return screen
}

export function useMedia(query: string) {
  const [on, setOn] = useState(() => matchMedia(query).matches)
  useEffect(() => {
    const media = matchMedia(query)
    const update = () => setOn(media.matches)
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [query])
  return on
}
