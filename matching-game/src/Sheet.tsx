import React, { useEffect, useRef, useState, type ReactNode } from 'react'

/** A panel over the board. A small one has only its title and its own button.
    `beside` keeps clear of the clock column instead of centring on the whole screen.
    `top` stays put under the title while the rest scrolls, on a closed phone held upright.
    `hold` ignores taps for a moment, for a panel that appears during fast play. */
export function Sheet({ title, small, beside, hold, action, top, onClose, children }: { title: string; small?: boolean; beside?: boolean; hold?: boolean; action?: ReactNode; top?: ReactNode; onClose: () => void; children: ReactNode }) {
  const panel = useRef<HTMLDivElement>(null)
  const [scrolls, setScrolls] = useState(false)
  const [held, setHeld] = useState(!!hold)
  useEffect(() => {
    const id = setTimeout(() => setHeld(false), 700)
    return () => clearTimeout(id)
  }, [])
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    panel.current?.focus()
    return () => before?.focus?.()
  }, [])
  useEffect(() => {
    const el = panel.current!
    const size = new ResizeObserver(() => setScrolls(el.scrollHeight > el.clientHeight))
    size.observe(el)
    return () => size.disconnect()
  }, [])
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') onClose()
    if (e.key !== 'Tab') return
    const stops = [...panel.current!.querySelectorAll<HTMLElement>('button:not(:disabled),input')]
    const edge = e.shiftKey ? stops[0] : stops.at(-1)
    if (document.activeElement === edge || document.activeElement === panel.current && e.shiftKey) {
      e.preventDefault()
      ;(e.shiftKey ? stops.at(-1) : stops[0])?.focus()
    }
  }
  return (
    <div className={`scrim ${small ? 'small' : ''} ${beside ? 'beside' : ''}`} style={held ? { pointerEvents: 'none' } : undefined} onClick={e => !small && e.target === e.currentTarget && onClose()}>
      <div className={scrolls ? 'sheet scrolls' : 'sheet'} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={panel} onKeyDown={onKeyDown}>
        <div className={top ? 'top stays' : 'top'}>
          <header>
            {!small && <button id="close" className="round" aria-label="Close" onClick={onClose}>
              <svg viewBox="0 0 24 24"><path d="M6 6 18 18M18 6 6 18" /></svg>
            </button>}
            <h2>{title}</h2>
            {action}
          </header>
          {top}
        </div>
        {children}
      </div>
    </div>
  )
}
