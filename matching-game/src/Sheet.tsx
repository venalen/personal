import React, { useEffect, useRef, type ReactNode } from 'react'

/** A panel over the board. A small one has only its title and its own button. */
export function Sheet({ title, small, action, onClose, children }: { title: string; small?: boolean; action?: ReactNode; onClose: () => void; children: ReactNode }) {
  const panel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    panel.current?.focus()
    return () => before?.focus?.()
  }, [])
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') onClose()
    if (e.key !== 'Tab') return
    const stops = [...panel.current!.querySelectorAll<HTMLElement>('button:not(:disabled)')]
    const edge = e.shiftKey ? stops[0] : stops.at(-1)
    if (document.activeElement === edge || document.activeElement === panel.current && e.shiftKey) {
      e.preventDefault()
      ;(e.shiftKey ? stops.at(-1) : stops[0])?.focus()
    }
  }
  return (
    <div className={small ? 'scrim small' : 'scrim'} onClick={e => !small && e.target === e.currentTarget && onClose()}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={panel} onKeyDown={onKeyDown}>
        <header>
          <h2>{title}</h2>
          {action}
          {!small && <button id="close" className="round" aria-label="Close" onClick={onClose}>
            <svg viewBox="0 0 24 24"><path d="M6 6 18 18M18 6 6 18" /></svg>
          </button>}
        </header>
        {children}
      </div>
    </div>
  )
}
