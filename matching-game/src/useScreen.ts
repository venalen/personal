import { useEffect, useState } from 'react'
import type { Screen } from './layout.ts'

function measure(probe: HTMLElement): Screen {
  const css = getComputedStyle(probe)
  return {
    w: window.innerWidth,
    h: window.innerHeight,
    insets: {
      top: parseFloat(css.paddingTop) || 0, right: parseFloat(css.paddingRight) || 0,
      bottom: parseFloat(css.paddingBottom) || 0, left: parseFloat(css.paddingLeft) || 0,
    },
  }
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
    const update = () => setScreen(measure(probe))
    const resize = new ResizeObserver(update)
    resize.observe(document.documentElement)
    window.addEventListener('resize', update)
    return () => {
      resize.disconnect()
      window.removeEventListener('resize', update)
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
