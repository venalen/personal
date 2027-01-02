import React, { useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react'
import { clashes, play, shuffle, type Card, type Triple } from './game.ts'
import { layout, type Insets } from './layout.ts'
import { store, type Save } from './save.ts'
import { bestOf, merge, type Finish } from './history.ts'
import { resolveTheme, THEMES, type Theme } from './themes.ts'
import { describe, SharedDefs, Symbols } from './CardFace.tsx'
import { NAME } from './name.ts'
import { Sheet } from './Sheet.tsx'
import { useScreen } from './useScreen.ts'

const WORDS = { count: 'number', shape: 'shape', color: 'colour', fill: 'fill' }
const clock = (ms: number) => {
  const s = Math.floor(ms / 1000)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
const list = (words: string[]) => words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`

type Panel = 'menu' | 'pause' | 'help' | 'history' | 'colours' | 'done' | null

export function App({ saved }: { saved: Save }) {
  const [game, act] = useReducer(play, saved.game)
  const [elapsed, setElapsed] = useState(saved.elapsed)
  const [themeId, setThemeId] = useState(saved.theme)
  const [showTime, setShowTime] = useState(saved.showTime)
  const [history, setHistory] = useState(saved.history)
  const [panel, setPanel] = useState<Panel>(null)
  const [home, setHome] = useState(true)
  const best = bestOf(history)
  const [note, setNote] = useState('')
  const screen = useScreen()
  const theme = resolveTheme(themeId)
  const place = layout(screen, game.board.length)

  useLayoutEffect(() => {
    const root = document.documentElement
    root.classList.toggle('glass', !!theme.glass)
    root.style.setProperty('--scene', theme.scene ?? 'none')
    root.style.colorScheme = theme.dark ? 'dark' : 'light'
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', theme.bg)
    for (const [name, value] of Object.entries({ bg: theme.bg, ink: theme.ink, ring: theme.ring ?? theme.ink, card: theme.card, sheet: theme.sheet, c0: theme.colors[0], c1: theme.colors[1], c2: theme.colors[2] }))
      root.style.setProperty(`--${name}`, value)
  }, [theme])

  useEffect(() => {
    store({ game, elapsed, theme: themeId, showTime, history })
  }, [game, elapsed, themeId, showTime, history])

  // Time only runs while the board is in view. The ref has the exact total;
  // leaving the board adds the last part-second before a finish is recorded.
  const time = useRef(saved.elapsed)
  useEffect(() => {
    if (home || panel || game.done) return
    let last = performance.now()
    const advance = () => {
      const now = performance.now()
      if (!document.hidden) time.current += Math.min(now - last, 2000)
      last = now
      setElapsed(time.current)
    }
    const id = setInterval(advance, 1000)
    return () => { clearInterval(id); advance() }
  }, [home, panel, game.done])

  useEffect(() => {
    if (!game.verdict) return
    if (game.verdict === 'miss') {
      const why = clashes(game.selected as Triple).map(t => WORDS[t])
      setNote(`No match: check ${list(why)}`)
    }
    const id = setTimeout(() => act({ type: 'settle' }), game.verdict === 'match' ? 380 : 1100)
    return () => clearTimeout(id)
  }, [game.verdict, game.selected])

  const deals = useRef(game.extraDeals)
  useEffect(() => {
    if (game.extraDeals > deals.current) setNote('No match left, so 3 more cards were dealt')
    deals.current = game.extraDeals
  }, [game.extraDeals])

  const wasDone = useRef(game.done)
  useEffect(() => {
    if (game.done && !wasDone.current) {
      setPanel('done')
      const finish = { id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, at: Date.now(), ms: time.current, hints: game.hints }
      setHistory(h => merge(h, [finish]))
    }
    wasDone.current = game.done
  }, [game.done])

  useEffect(() => {
    if (!note) return
    const id = setTimeout(() => setNote(''), 2600)
    return () => clearTimeout(id)
  }, [note])

  const restart = () => {
    deals.current = Infinity // the fresh deal is not news
    act({ type: 'new', deck: shuffle() })
    time.current = 0
    setElapsed(0)
    setNote('')
    setPanel(null)
    setHome(false)
  }

  const px = (name: string, { left, right, top, bottom }: Insets) =>
    Object.fromEntries(Object.entries({ l: left, r: right, t: top, b: bottom }).map(([k, v]) => [`--${name}${k}`, `${v}px`]))
  const space = { ...px('', place.edges), ...px('in-', screen.insets) } as React.CSSProperties

  // No studying the board while the clock is stopped.
  const covered = panel !== null && !game.done

  const last = game.found.at(-1)
  const stats: [string, string | number][] = [['Found', game.found.length], ['In deck', game.deck.length]]
  if (showTime) stats.push(['Time', clock(elapsed)])

  return (
    <div className={`app ${place.mode} at-${place.buttons} ${covered ? 'covered' : ''}`} style={space}>
      <SharedDefs />
      {home && <Start {...{ game, elapsed, theme, restart }} covered={!!panel} onContinue={() => setHome(false)} onOpen={setPanel} />}
      {!home && <h1 className="sr">{NAME}</h1>}
      {!home && <main {...(panel ? { inert: '' } : {})}>
        <section className="info" aria-label="Progress">
          <dl>{stats.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
          {last && <div className="last" role="img" aria-label={`Last match: ${last.map(c => describe(c, theme)).join(', ')}`}>
            {last.map(c => <span key={c}><Symbols card={c} /></span>)}
          </div>}
        </section>
        <section aria-label="Board">
          {game.board.map((card, i) => {
            const box = place.cards[i]!
            const picked = game.selected.includes(card)
            return (
              <CardButton key={card} card={card} label={describe(card, theme)} box={box} order={i}
                state={picked ? game.verdict ?? 'picked' : game.hinted.includes(card) ? 'hinted' : ''}
                onPick={() => { setNote(''); act({ type: 'pick', card }) }} />
            )
          })}
        </section>
        <nav aria-label="Game">
          <button id="pause" disabled={game.done} onClick={() => setPanel('pause')}><svg viewBox="0 0 24 24"><path d="M8 6v12M16 6v12" /></svg>Pause</button>
          <button id="menu" onClick={() => setPanel('menu')}><svg viewBox="0 0 24 24"><path d="M4 7h16M4 12h16M4 17h16" /></svg>Menu</button>
          <button id="hint" disabled={game.done || game.hinted.length === 3} onClick={() => act({ type: 'hint' })}><svg viewBox="0 0 24 24"><path d="M9 18h6M10 21h4M9 15c0-2-3-3-3-6.5a6 6 0 0 1 12 0C18 12 15 13 15 15Z" /></svg>Hint</button>
        </nav>
      </main>}
      <p className={note ? 'note on' : 'note'} role="status">{note}</p>

      {panel === 'menu' && <Menu {...{ game, theme, themeId, setThemeId, showTime, setShowTime, restart }} onOpen={setPanel} onClose={() => setPanel(null)} />}
      {panel === 'pause' && (
        <Sheet title="Paused" small onClose={() => setPanel(null)}>
          <button id="resume" className="main" onClick={() => setPanel(null)}>Resume</button>
        </Sheet>
      )}
      {panel === 'help' && <Help theme={theme} onClose={() => setPanel(null)} />}
      {panel === 'colours' && <Sheet title="Colours" onClose={() => setPanel(null)}><Themes {...{ themeId, setThemeId }} /></Sheet>}
      {panel === 'history' && <History games={history} best={best} onChange={setHistory} onClose={() => setPanel(null)} />}
      {panel === 'done' && (
        <Sheet title="Deck cleared" onClose={() => setPanel(null)}>
          <p className="total">{clock(elapsed)}</p>
          <dl className="score">
            <div><dt>Best without hints</dt><dd>{best ? clock(best.ms) : 'None yet'}</dd></div>
            <div><dt>Matches</dt><dd>{game.found.length}</dd></div>
            <div><dt>Wrong picks</dt><dd>{game.misses}</dd></div>
            <div><dt>Hints</dt><dd>{game.hints}</dd></div>
          </dl>
          <button id="again" className="main" onClick={restart}>Play again</button>
        </Sheet>
      )}
    </div>
  )
}

function CardButton({ card, label, box, order, state, onPick }: {
  card: Card; label: string; box: { x: number; y: number; w: number; h: number }; order: number; state: string; onPick: () => void
}) {
  // Size from the card so one, two or three symbols all match.
  const size = Math.min(box.w / 3.9, box.h * 0.5)
  return (
    <button className={`card ${state}`} aria-label={label} aria-pressed={state !== '' && state !== 'hinted'}
      style={{ width: box.w, height: box.h, transform: `translate(${box.x}px,${box.y}px)`, '--size': `${size}px`, '--delay': `${(order % 4) * 35}ms` } as React.CSSProperties}
      // Act on touch-down for speed; keyboards and screen readers send detail 0.
      onPointerDown={e => e.button === 0 && e.isPrimary && onPick()}
      onClick={e => e.detail === 0 && onPick()}>
      <span className="face"><Symbols card={card} /></span>
    </button>
  )
}

/** Asks first when it would throw away matches already found. */
function NewGame({ game, restart, main }: { game: Save['game']; restart: () => void; main?: boolean }) {
  const [sure, setSure] = useState(false)
  const underway = game.found.length > 0 && !game.done
  return sure
    ? <div className="confirm"><p>This ends your current game.</p><button id="keep" onClick={() => setSure(false)}>Keep it</button><button id="start" className="main" onClick={restart}>Start over</button></div>
    : <button id="new" className={main ? 'main' : 'plain'} onClick={() => underway ? setSure(true) : restart()}>New game</button>
}

/** Shown each time the game is opened. The clock does not run here. */
function Start({ game, elapsed, theme, covered, restart, onContinue, onOpen }: {
  game: Save['game']; elapsed: number; theme: Theme; covered: boolean
  restart: () => void; onContinue: () => void; onOpen: (p: Panel) => void
}) {
  const underway = !game.done && (elapsed > 0 || game.found.length > 0)
  const found = game.found.length
  return (
    <section className="start" aria-label="Start" {...(covered ? { inert: '' } : {})}>
      <div className="fan" role="img" aria-label={[0, 13, 26].map(c => describe(c, theme)).join(', ')}>{[0, 13, 26].map(c => <span key={c}><Symbols card={c} /></span>)}</div>
      <h1>{NAME}</h1>
      {underway && <button id="continue" className="main" onClick={onContinue}>Continue<small>{clock(elapsed)}, {found} {found === 1 ? 'match' : 'matches'} found</small></button>}
      <NewGame game={game} restart={restart} main={!underway} />
      <div className="more">
        <button id="start-history" onClick={() => onOpen('history')}>Past games</button>
        <button id="start-help" onClick={() => onOpen('help')}>Rules</button>
        <button id="start-colours" onClick={() => onOpen('colours')}>Colours</button>
      </div>
    </section>
  )
}

function Themes({ themeId, setThemeId }: { themeId: string; setThemeId: (id: string) => void }) {
  return (
    <div className="themes">
      {THEMES.map(t => (
        <button key={t.id} id={`theme-${t.id}`} aria-pressed={resolveTheme(themeId) === t} onClick={() => setThemeId(t.id)}>
          <span className={t.glass ? 'swatch glassy' : 'swatch'} style={{ backgroundColor: t.bg, backgroundImage: t.scene?.replaceAll('vmax', 'px') }}>
            <i style={{ background: t.card }}>{t.colors.map(c => <b key={c} style={{ background: c }} />)}</i>
          </span>
          {t.name}
        </button>
      ))}
    </div>
  )
}

function Menu({ game, theme, themeId, setThemeId, showTime, setShowTime, restart, onOpen, onClose }: {
  game: Save['game']; theme: Theme; themeId: string; setThemeId: (id: string) => void
  showTime: boolean; setShowTime: (on: boolean) => void; restart: () => void; onOpen: (p: Panel) => void; onClose: () => void
}) {
  return (
    <Sheet title={NAME} onClose={onClose}>
      <NewGame game={game} restart={restart} main />
      <div className="pair">
        <button id="history" className="plain" onClick={() => onOpen('history')}>Past games</button>
        <button id="help" className="plain" onClick={() => onOpen('help')}>Rules</button>
      </div>
      <h3>Colours</h3>
      <Themes {...{ themeId, setThemeId }} />
      <button id="time" className="toggle" role="switch" aria-checked={showTime} onClick={() => setShowTime(!showTime)}>Show the time<i /></button>
    </Sheet>
  )
}

const day = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })
const hour = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' })

function History({ games, best, onChange, onClose }: { games: Finish[]; best: Finish | null; onChange: (games: Finish[]) => void; onClose: () => void }) {
  const [editing, setEditing] = useState(false)
  const [picked, setPicked] = useState<string[]>([])
  const all = picked.length === games.length
  const edit = editing && games.length > 0
  const toggle = (id: string) => setPicked(picked.includes(id) ? picked.filter(x => x !== id) : [...picked, id])
  const remove = () => {
    onChange(games.filter(g => !picked.includes(g.id)))
    setPicked([])
    setEditing(false)
  }
  return (
    <Sheet title="Past games" onClose={onClose}
      action={games.length > 0 && <button id="edit" className="link" onClick={() => { setEditing(!edit); setPicked([]) }}>{edit ? 'Cancel' : 'Edit'}</button>}>
      {best && <p>Best without hints: <strong>{clock(best.ms)}</strong></p>}
      {games.length === 0 ? <p>Each game you finish will be listed here with its time.</p> : (
        <ol className="games">
          {edit && <li><button id="pick-all" className="pick" role="checkbox" aria-checked={all} onClick={() => setPicked(all ? [] : games.map(g => g.id))}><Box />Select all</button></li>}
          {games.map(g => {
            const row = <>
              <span>{day.format(g.at)}<small>{hour.format(g.at)}{g.hints > 0 && `, ${g.hints} hint${g.hints > 1 ? 's' : ''}`}</small></span>
              <b>{g === best && <Medal />}{clock(g.ms)}</b>
            </>
            return <li key={g.id}>{edit
              ? <button className="pick" role="checkbox" aria-checked={picked.includes(g.id)} onClick={() => toggle(g.id)}><Box />{row}</button>
              : row}</li>
          })}
        </ol>
      )}
      {edit && <button id="delete" className="main danger" disabled={picked.length === 0} onClick={remove}>{picked.length ? `Delete ${picked.length} game${picked.length > 1 ? 's' : ''}` : 'Delete'}</button>}
    </Sheet>
  )
}

const Box = () => <svg className="box" viewBox="0 0 24 24" aria-hidden="true"><rect x="1.5" y="1.5" width="21" height="21" rx="6" /><path d="m6.5 12.5 4 4 7-8.5" /></svg>

const Medal = () => (
  <svg className="medal" viewBox="0 0 24 24" role="img" aria-label="Best time">
    <path d="M5 1h5l3.5 8h-5z" fill="#c2412f" /><path d="M19 1h-5l-3.5 8h5z" fill="#e2604b" />
    <circle cx="12" cy="15.5" r="7" fill="#f2b632" stroke="#9a6a08" strokeWidth="1.4" />
    <path d="m12 11.4 1.25 2.6 2.85.38-2.08 1.98.52 2.84L12 17.8l-2.54 1.4.52-2.84-2.08-1.98 2.85-.38z" fill="#9a6a08" />
  </svg>
)

function Help({ theme, onClose }: { theme: Theme; onClose: () => void }) {
  // count, shape, colour, fill as base-3 digits
  const id = (...d: number[]) => d.reduce((n, x) => n * 3 + x, 0)
  const row = (cards: number[]) => <div className="row" role="img" aria-label={cards.map(c => describe(c, theme)).join(', ')}>{cards.map(c => <span key={c}><Symbols card={c} /></span>)}</div>
  return (
    <Sheet title="Rules" onClose={onClose}>
      <p>Pick three cards that match. Check number, shape, colour and fill one at a time: each must be the same on all three cards, or different on all three.</p>
      {row([id(0, 0, 0, 0), id(1, 0, 1, 0), id(2, 0, 2, 0)])}
      <p><strong>A match.</strong> Shape and fill are the same. Number and colour all differ.</p>
      {row([id(1, 1, 0, 0), id(1, 1, 0, 2), id(1, 2, 0, 1)])}
      <p><strong>Not a match.</strong> Two are ovals and one is a squiggle.</p>
      <p>There is always a match on the board. If a deal has none, extra cards are added for you.</p>
    </Sheet>
  )
}
