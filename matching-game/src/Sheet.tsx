import React, { useEffect, useRef, useState, type ReactNode } from 'react'

/** A panel over the board. Its title stays put and the rest scrolls if it doesn't fit.
    A small one has only its title and its own button.
    `tall` is for a panel that can be level with a closed Duo's clock: its title row stops short of it.
    `cap` keeps a long one short. `top` and `foot` stay put with the title, above and below what scrolls.
    `hold` ignores taps for a moment, for a panel that appears during fast play. */
export function Sheet({ title, small, tall, cap, hold, action, top, foot, onClose, children }: { title: string; small?: boolean; tall?: boolean; cap?: 'games' | 'text'; hold?: boolean; action?: ReactNode; top?: ReactNode; foot?: ReactNode; onClose: () => void; children: ReactNode }) {
  const panel = useRef<HTMLDivElement>(null)
  const body = useRef<HTMLDivElement>(null)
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
    const el = body.current!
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
    <div className={`scrim ${small ? 'small' : ''} ${tall ? 'tall-sheet' : ''}`} style={held ? { pointerEvents: 'none' } : undefined} onClick={e => !small && e.target === e.currentTarget && onClose()}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={panel} onKeyDown={onKeyDown}>
        <header>
          <h2>{title}</h2>
          {action}
          {!small && <button id="close" className="round" aria-label="Close" onClick={onClose}>
            <svg viewBox="0 0 24 24"><path d="M6 6 18 18M18 6 6 18" /></svg>
          </button>}
        </header>
        {top}
        <div className={`body ${scrolls ? 'scrolls' : ''} ${cap ? `cap-${cap}` : ''}`} ref={body}>{children}</div>
        {foot}
      </div>
    </div>
  )
}
