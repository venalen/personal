import React, { useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react'
import { atStake, CALL_MS, callLeft, type Choices, clashes, DAILY_MATCHES, MODES, newGame, PENALTY, play, scoreOf, shuffle, SPRINT_MS, timeLeft, type Action, type Card, type Game, type Mode, type Player, type Triple } from './game.ts'
import { dailyGame, dateOf, dayOf, extend, streakOn } from './daily.ts'
import { layout, type Insets } from './layout.ts'
import { store, type Save } from './save.ts'
import { BackupError } from './backup.ts'
import { bestOf, lastNames, merge, modeOf, type Finish } from './history.ts'
import { playerColors, PLAYERS, resolveTheme, THEMES, type Theme } from './themes.ts'
import { describe, SharedDefs, Symbols } from './CardFace.tsx'
import { NAME } from './name.ts'
import { Sheet } from './Sheet.tsx'
import { useScreen } from './useScreen.ts'
import { useBackup, type BackupState } from './useBackup.ts'

const WORDS = { count: 'number', shape: 'shape', color: 'colour', fill: 'fill' }
const clock = (ms: number) => {
  const s = Math.floor(ms / 1000)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
const list = (words: string[]) => words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`

const NAMES: Record<Mode, string> = { classic: 'Classic', sprint: 'Sprint', daily: 'Daily', two: 'Two player' }
const HOME_MODES = ['classic', 'sprint', 'daily'] as const
const underway = (game: Game, ms: number) => !game.done && (ms > 0 || game.found.length > 0)
const plural = (n: number, word: string, many = `${word}s`) => `${n} ${n === 1 ? word : many}`
/** How far an unfinished game has got, in two short parts. */
const progress = (g: Game, ms: number): [string, string] =>
  g.two ? [`${scoreOf(g.two, 0)} to ${scoreOf(g.two, 1)}`, `${g.deck.length} in the deck`]
  : g.mode === 'daily' ? [`${g.found.length} of ${DAILY_MATCHES}`, '']
  : [`${g.found.length} found`, g.mode === 'sprint' ? `${countdown(timeLeft(g, ms))} left` : `${clock(ms)} so far`]
const matches = (n: number) => plural(n, 'match', 'matches')
/** What a finished game is judged on. */
const result = (f: Finish) => modeOf(f) === 'sprint' ? matches(f.found!) : clock(f.ms)
/** Rounded up, so it reads 0:00 only when time is up. */
const countdown = (ms: number) => clock(Math.ceil(ms / 1000) * 1000)

/** Today's date, kept current past midnight and after the phone sleeps. */
function useToday() {
  const [today, setToday] = useState(() => dayOf())
  useEffect(() => {
    const check = () => setToday(dayOf())
    const id = setInterval(check, 15000)
    document.addEventListener('visibilitychange', check)
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', check) }
  }, [])
  return today
}

type Panel = 'resume' | 'setup' | 'menu' | 'pause' | 'help' | 'history' | 'backup' | 'colours' | 'done' | null

export function App({ saved }: { saved: Save }) {
  const [mode, setMode] = useState<Mode>('classic')
  const [games, send] = useReducer((all: Save['games'], [m, action]: [Mode, Action]) => ({ ...all, [m]: play(all[m], action) }), saved.games)
  const [times, setTimes] = useState(saved.times)
  const [streak, setStreak] = useState(saved.streak)
  const game = games[mode]
  const act = (action: Action) => send([mode, action])
  const left = timeLeft(game, times[mode])
  const turn = game.two ? callLeft(game.two, times.two) : CALL_MS
  const [players, setPlayers] = useState(saved.players)
  const today = useToday()
  const [themeId, setThemeId] = useState(saved.theme)
  const [showTime, setShowTime] = useState(saved.showTime)
  const [history, setHistory] = useState(saved.history)
  const [panel, setPanel] = useState<Panel>(null)
  /** The ID of the last game finished since opening. */
  const [ended, setEnded] = useState<string | null>(null)
  // Its names can change until its panel is closed.
  const backup = useBackup({ history, open: panel === 'done' && game.two ? ended : null, streak, setHistory, setStreak })
  const [home, setHome] = useState(true)
  const best = bestOf(history, mode)
  const [note, setNote] = useState('')
  /** Which player a note is for. Null is both. */
  const [noteTo, setNoteTo] = useState<Player | null>(null)
  const tell = (text: string, to: Player | null = null) => { setNote(text); setNoteTo(to) }
  const screen = useScreen()
  const theme = resolveTheme(themeId)
  const place = layout(screen, game.board.length, mode === 'daily' ? 12 : 0, game.two ? game.two.beside ? 'beside' : 'across' : false)

  useLayoutEffect(() => {
    const root = document.documentElement
    root.classList.toggle('glass', !!theme.glass)
    root.style.setProperty('--scene', theme.scene ?? 'none')
    root.style.colorScheme = theme.dark ? 'dark' : 'light'
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', theme.bg)
    for (const [name, value] of Object.entries({ bg: theme.bg, ink: theme.ink, ring: theme.ring ?? theme.ink, 'card-ink': theme.cardInk ?? theme.ink, card: theme.card, sheet: theme.sheet, c0: theme.colors[0], c1: theme.colors[1], c2: theme.colors[2], ...playerColors(theme) }))
      root.style.setProperty(`--${name}`, value)
  }, [theme])

  useEffect(() => {
    store({ games, times, streak, theme: themeId, showTime, players, history })
  }, [games, times, streak, themeId, showTime, players, history])

  // Time only runs while the board is in view. The ref has the exact total;
  // leaving the board adds the last part-second before a finish is recorded.
  const time = useRef({ ...saved.times })
  useEffect(() => {
    if (home || panel || game.done) return
    let last = performance.now()
    const advance = () => {
      const now = performance.now()
      if (!document.hidden) time.current[mode] += Math.min(now - last, 2000)
      last = now
      setTimes({ ...time.current })
    }
    const id = setInterval(advance, mode === 'sprint' || mode === 'two' ? 100 : 1000)
    return () => { clearInterval(id); advance() }
  }, [home, panel, mode, game.done])

  useEffect(() => {
    if (mode !== 'sprint' && mode !== 'two' || home || game.done) return
    if (mode === 'sprint' && left === 0) return act({ type: 'timeUp' })
    // Leaving the app pauses these, so coming back does not cost time.
    const away = () => { if (document.hidden) setPanel(p => p ?? 'pause') }
    document.addEventListener('visibilitychange', away)
    return () => document.removeEventListener('visibilitychange', away)
  }, [mode, home, game.done, left === 0])

  const caller = game.two?.caller ?? null
  // Whether a point rode on this turn, as it was before the third card.
  const stake = useRef(false)
  if (!game.verdict) stake.current = !!game.two && atStake(game.two)
  useEffect(() => {
    if (turn > 0 || game.verdict || caller === null) return
    tell(atStake(game.two!) ? 'Out of time. −1 point' : 'Out of time', caller)
    act({ type: 'expire' })
  }, [turn === 0, game.verdict, caller])

  useEffect(() => {
    if (!game.verdict) return
    if (game.verdict === 'miss') {
      const why = clashes(game.selected as Triple).map(t => WORDS[t])
      tell(`${mode === 'sprint' ? `−${PENALTY.miss / 1000} seconds. Check` : stake.current ? '−1 point. Check' : 'No match: check'} ${list(why)}`, caller)
    }
    if (game.verdict === 'repeat') tell('You already found that one')
    const id = setTimeout(() => act({ type: 'settle' }), game.verdict === 'match' ? 380 : game.verdict === 'repeat' ? 700 : 1100)
    return () => clearTimeout(id)
  }, [mode, game.verdict, game.selected])

  // Compared with the last look at the same game, so switching games is not news.
  const seen = useRef(game)
  useEffect(() => {
    const before = seen.current
    seen.current = game
    if (before.mode !== game.mode || game.found.length < before.found.length) return
    if (!game.done || before.done) return
    const finish = { id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, at: Date.now(), ms: time.current[mode], hints: game.hints, mode, ...(mode === 'sprint' && { found: game.found.length }), ...(game.two && { scores: [scoreOf(game.two, 0), scoreOf(game.two, 1)] as [number, number], names: lastNames(history) }) }
    setEnded(finish.id)
    setHistory(h => merge(h, [finish]))
    if (!game.day) return setPanel('done')
    setStreak(s => extend(s, game.day!))
    // Let the last match reach the list first.
    const id = setTimeout(() => setPanel(p => p ?? 'done'), 750)
    return () => clearTimeout(id)
  }, [game])

  useEffect(() => {
    if (!note) return
    const id = setTimeout(() => setNote(''), 2600)
    return () => clearTimeout(id)
  }, [note])

  const begin = (m: Mode) => {
    const dealt = m === 'daily' ? dailyGame(today) : newGame(shuffle(), m)
    // The players' choices carry over from the last two player game.
    const fresh = m === 'two' ? play(dealt, { type: 'choose', choice: { penalty: games.two.two!.penalty, beside: games.two.two!.beside } }) : dealt
    seen.current = fresh // the fresh deal is not news
    send([m, { type: 'new', game: fresh }])
    time.current[m] = 0
    setTimes({ ...time.current })
    enter(m)
    if (m === 'two') setPanel('setup')
  }
  const enter = (m: Mode) => {
    setMode(m)
    setNote('')
    setPanel(null)
    setHome(false)
  }
  const restart = () => begin(mode)
  const goHome = () => { setNote(''); setPanel(null); setHome(true) }
  /** From the start page: deal a new game, or ask first if that mode has one underway.
      Daily just carries on, as its board is the same all day. */
  const open = (m: Mode) => {
    const g = games[m]
    if (m === 'daily' ? g.day !== today : !underway(g, times[m])) return begin(m)
    // Nobody is ready to pick straight from the start page.
    if (m === 'two') send([m, { type: 'release' }])
    if (m !== 'daily') {
      setMode(m)
      return setPanel('resume')
    }
    enter(m)
    if (g.done) setPanel('done')
  }

  const px = (name: string, { left, right, top, bottom }: Insets) =>
    Object.fromEntries(Object.entries({ l: left, r: right, t: top, b: bottom }).map(([k, v]) => [`--${name}${k}`, `${v}px`]))
  const space = { ...px('', place.edges), ...px('in-', screen.insets) } as React.CSSProperties

  // No studying the board while the clock is stopped.
  const covered = panel !== null && !game.done

  const last = game.found.at(-1)
  const two = game.two
  const call = (player: Player) => { setNote(''); act({ type: 'call', player, at: time.current.two }) }
  const pick = (card: Card) => {
    // Keep a note that is still up: it may say why a turn just ended.
    if (two && caller === null) return note ? undefined : tell('Tap your hand first')
    setNote('')
    act({ type: 'pick', card })
  }
  const allHinted = game.hinted.length === 3
  const stats: [string, string | number][] = [['Found', mode === 'daily' ? `${game.found.length}/${DAILY_MATCHES}` : game.found.length]]
  if (mode === 'classic') stats.push(['In deck', game.deck.length])
  // A countdown has to be seen, whatever the setting.
  if (mode === 'sprint') stats.push(['Left', countdown(left)])
  else if (showTime) stats.push(['Time', clock(times[mode])])

  return (
    <div className={`app ${mode} ${place.mode} at-${place.buttons} ${covered ? 'covered' : ''} ${two && game.done ? 'over' : ''} ${two?.beside ? 'beside' : ''} ${caller === null ? '' : `turn-${caller}`}`} style={space}>
      <SharedDefs />
      {home && <Start {...{ games, times, history, theme, today, players, setPlayers }} streak={streakOn(streak, today)} covered={!!panel} onPlay={open} onOpen={setPanel} />}
      {!home && <h1 className="sr">{NAME}</h1>}
      {!home && <main {...(panel ? { inert: '' } : {})}>
        {two?.beside && place.mode === 'tall' && <section className="info" aria-label="Progress"><dl><div><dt>In deck</dt><dd>{game.deck.length}</dd></div></dl></section>}
        {two ? ([0, 1] as const).map(p => <Side key={p} player={p} game={game} left={turn} onCall={() => call(p)} />) : <section className="info" aria-label="Progress">
          <dl>{stats.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
          {mode === 'daily' ? <FoundList found={game.found} theme={theme} /> : last && <div className="last" role="img" aria-label={`Last match: ${last.map(c => describe(c, theme)).join(', ')}`}>
            {last.map(c => <span key={c}><Symbols card={c} /></span>)}
          </div>}
        </section>}
        <section className="board" aria-label="Board">
          {game.board.map((card, i) => {
            const box = place.cards[i]!
            const picked = game.selected.includes(card)
            return (
              <CardButton key={card} card={card} label={describe(card, theme) + (game.hinted.includes(card) ? ', hinted' : '')} box={box} order={i}
                state={picked ? game.verdict ?? 'picked' : game.hinted.includes(card) ? 'hinted' : ''}
                shared={!!two} onPick={() => pick(card)} />
            )
          })}
        </section>
        <nav aria-label="Game">
          <button id="pause" disabled={game.done} onClick={() => setPanel('pause')}><svg viewBox="0 0 24 24"><path d="M8 6v12M16 6v12" /></svg>Pause</button>
          <button id="menu" onClick={() => setPanel('menu')}><svg viewBox="0 0 24 24"><path d="M4 7h16M4 12h16M4 17h16" /></svg>Menu</button>
          {!two && <button id="hint" disabled={game.done || !allHinted && mode === 'sprint' && left <= PENALTY.hint} onClick={() => allHinted ? tell('The three outlined cards are a match') : act({ type: 'hint' })}><svg viewBox="0 0 24 24"><path d="M9 18h6M10 21h4M9 15c0-2-3-3-3-6.5a6 6 0 0 1 12 0C18 12 15 13 15 15Z" /></svg>Hint{game.hinted.length > 0 && ` ${game.hinted.length}/3`}</button>}
        </nav>
      </main>}
      <p className={note && (noteTo !== 1 || two?.beside) ? 'note on' : 'note'} role="status">{note}</p>
      {two && !two.beside && <p className={note && noteTo !== 0 ? 'note far on' : 'note far'} aria-hidden="true">{note}</p>}

      {panel === 'menu' && <Menu {...{ game, theme, themeId, setThemeId, showTime, setShowTime, restart, goHome, act }} onOpen={setPanel} onClose={() => setPanel(null)} />}
      {panel === 'resume' && (
        <Sheet title={NAMES[mode]} onClose={() => setPanel(null)}>
          <p>{progress(game, times[mode]).join(', ')}</p>
          <div className="pair"><button id="fresh" className="plain" onClick={restart}>New game</button><button id="continue" className="main" onClick={() => enter(mode)}>Continue</button></div>
        </Sheet>
      )}
      {panel === 'setup' && two && (
        <Sheet title="Two players" onClose={() => setPanel(null)}>
          <p>See a match? Tap your hand first.</p>
          <Choose two={two} act={act} />
          <button id="begin" className="main" onClick={() => setPanel(null)}>Start</button>
        </Sheet>
      )}
      {panel === 'pause' && (
        <Sheet title="Paused" small onClose={() => setPanel(null)}>
          <button id="resume" className="main" onClick={() => setPanel(null)}>Resume</button>
        </Sheet>
      )}
      {panel === 'help' && <Help theme={theme} onClose={() => setPanel(null)} />}
      {panel === 'colours' && <Sheet title="Colours" onClose={() => setPanel(null)}><Themes {...{ themeId, setThemeId }} /></Sheet>}
      {panel === 'history' && <History games={history} start={home ? 'classic' : mode} backup={backup} onBackup={() => setPanel('backup')} onClose={() => setPanel(null)}
        onDelete={ids => { backup.forget(ids); setHistory(h => h.filter(g => !ids.includes(g.id))) }} />}
      {panel === 'backup' && <SignIn onSignIn={backup.signIn} onDone={() => setPanel('history')} onClose={() => setPanel(null)} />}
      {panel === 'done' && two && <TwoDone two={two} names={history.find(g => g.id === ended)?.names ?? ['', '']} onHome={goHome} onAgain={restart} onClose={() => setPanel(null)}
        setNames={names => setHistory(h => h.map(g => g.id === ended ? { ...g, names } : g))} />}
      {panel === 'done' && !two && (
        <Sheet title={{ classic: 'Deck cleared', sprint: 'Sprint finished', daily: 'Daily solved', two: '' }[mode]} hold={mode === 'sprint'} onClose={() => setPanel(null)}>
          <p className="total">{mode === 'sprint' ? <>{game.found.length}<small>{game.found.length === 1 ? 'match' : 'matches'}</small></> : clock(times[mode])}</p>
          <dl className="score">
            {mode === 'daily'
              ? <div><dt>Streak</dt><dd>{plural(streakOn(streak, today), 'day')}</dd></div>
              : <div><dt>{mode === 'sprint' ? 'Best sprint' : 'Best without hints'}</dt><dd>{best ? result(best) : 'None yet'}</dd></div>}
            {mode === 'classic' && <div><dt>Matches</dt><dd>{game.found.length}</dd></div>}
            {(['misses', 'hints'] as const).map(k => {
              const cost = game[k] * PENALTY[k === 'hints' ? 'hint' : 'miss'] / 1000
              return <div key={k}><dt>{k === 'hints' ? 'Hints' : 'Wrong picks'}</dt><dd>{game[k]}{mode === 'sprint' && cost > 0 && <small>{'−'}{cost} s</small>}</dd></div>
            })}
          </dl>
          {mode === 'daily'
            ? <button id="done-home" className="main" onClick={goHome}>Home</button>
            : <div className="pair"><button id="done-home" className="plain" onClick={goHome}>Home</button><button id="again" className="main" onClick={restart}>Play again</button></div>}
        </Sheet>
      )}
    </div>
  )
}

const winner = (two: NonNullable<Game['two']>): Player | null => {
  const [a, b] = [scoreOf(two, 0), scoreOf(two, 1)]
  return a === b ? null : a > b ? 0 : 1
}

/** One player's end of the phone. Across the table, the far one is turned round to
    face them. Side by side, they have a bottom corner each. */
function Side({ player, game, left, onCall }: { player: Player; game: Game; left: number; onCall: () => void }) {
  const two = game.two!
  const score = scoreOf(two, player)
  const mine = two.caller === player
  const won = game.done && winner(two) === player
  return (
    <section className={`side p${player} ${!player ? 'near' : two.beside ? 'mate' : 'far'}`} aria-label={PLAYERS[player]}>
      <dl>
        <div><dt>{won ? 'Winner' : 'Score'}</dt><dd key={score}>{score}</dd></div>
        <div className="deck"><dt>In deck</dt><dd>{game.deck.length}</dd></div>
      </dl>
      {/* Never `disabled`, which would let a touch fall through to whatever is behind. */}
      <button id={`call-${player}`} className={`call ${mine ? 'mine' : ''}`} aria-label={`${PLAYERS[player]}: call a match`}
        aria-disabled={game.done || two.caller !== null} style={{ '--left': mine ? left / CALL_MS : 1 } as React.CSSProperties}
        // Any finger counts, not just the first one down: the other player may be touching too.
        onPointerDown={e => e.button === 0 && onCall()} onClick={e => e.detail === 0 && onCall()}>
        <Hand />
      </button>
    </section>
  )
}

/** A raised hand: four fingers, a thumb and a palm. */
const Hand = () => (
  <svg viewBox="0 0 48 48" aria-hidden="true" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
    <path d="M16.5 25V12M23 23V7M29.5 23V8.5M36 26V14" strokeWidth="5.2" />
    <path d="M7.5 27 15 35.5" strokeWidth="5.6" />
    <path d="M16 25.5H36V31C36 38 32 42 26.5 42C21 42 18 40 15 35.5Z" fill="currentColor" strokeWidth="5.2" />
  </svg>
)

type Names = NonNullable<Finish['names']>
const nameOf = (names: Names | undefined, p: Player) => names?.[p].trim() || PLAYERS[p]
const MAX_NAME = 12

/** Both scores of a past game, with each name underneath if either was given. */
const Scores = ({ scores, names }: { scores: [number, number]; names?: Names }) => {
  const named = names?.some(n => n.trim())
  return (
    <span className={named ? 'duel named' : 'duel'} role="img" aria-label={([0, 1] as const).map(p => `${nameOf(names, p)} ${scores[p]}`).join(', ')}>
      {([0, 1] as const).map(p => <span key={p} className={`p${p}`}><i>{scores[p]}</i>{named && <small>{nameOf(names, p)}</small>}</span>)}
    </span>
  )
}

/** The end of a two player game. The names start as the last game's. */
function TwoDone({ two, names, setNames, onHome, onAgain, onClose }: {
  two: NonNullable<Game['two']>; names: Names; setNames: (names: Names) => void; onHome: () => void; onAgain: () => void; onClose: () => void
}) {
  const won = winner(two)
  const change = (p: Player, name: string) => setNames(p ? [names[0], name] : [name, names[1]])
  return (
    <Sheet title={won === null ? 'It’s a tie' : `${nameOf(names, won)} wins`} hold keep lift onClose={onClose}
      foot={<div className="pair"><button id="done-home" className="plain" onClick={onHome}>Home</button><button id="again" className="main" onClick={onAgain}>Play again</button></div>}>
      <form className="columns" onSubmit={e => { e.preventDefault(); (document.activeElement as HTMLElement).blur() }}>
        {([0, 1] as const).map(p => <div key={p} className={`column p${p}`}>
          <input id={`name-${p}`} aria-label={`${PLAYERS[p]}’s name`} placeholder="Add name" maxLength={MAX_NAME} autoCapitalize="words" autoComplete="off" autoCorrect="off" spellCheck={false}
            enterKeyHint="done" value={names[p]} onChange={e => change(p, e.target.value)} onBlur={() => names[p] !== names[p].trim() && change(p, names[p].trim())} />
          <strong>{scoreOf(two, p)}</strong>
          <small>{two.lost.some(Boolean) ? `${matches(two.by.filter(x => x === p).length)}, ${two.lost[p]} lost` : plural(two.wrong[p], 'wrong pick')}</small>
        </div>)}
        {names[0] && names[1] && <button id="swap" type="button" aria-label="Swap names" onClick={() => setNames([names[1], names[0]])}>
          <svg viewBox="0 0 24 24"><path d="M5 8.5h13m-4-4 4 4-4 4M19 16H6m4-4-4 4 4 4" /></svg>
        </button>}
        {/* With two boxes, Enter needs a submit button to work. */}
        <button hidden />
      </form>
    </Sheet>
  )
}

function CardButton({ card, label, box, order, state, shared, onPick }: {
  card: Card; label: string; box: { x: number; y: number; w: number; h: number }; order: number; state: string; /** Two people are touching the screen. */ shared: boolean; onPick: () => void
}) {
  // Size from the card so one, two or three symbols all match.
  const size = Math.min(box.w / 3.9, box.h * 0.5)
  return (
    <button data-card={card} className={`card ${state}`} aria-label={label} aria-pressed={state !== '' && state !== 'hinted'}
      style={{ width: box.w, height: box.h, transform: `translate(${box.x}px,${box.y}px)`, '--size': `${size}px`, '--delay': `${(order % 4) * 35}ms` } as React.CSSProperties}
      // Act on touch-down for speed; keyboards and screen readers send detail 0.
      onPointerDown={e => e.button === 0 && (shared || e.isPrimary) && onPick()}
      onClick={e => e.detail === 0 && onPick()}>
      <span className="face"><Symbols card={card} /></span>
    </button>
  )
}

/** Asks first when it would throw away matches already found. */
function NewGame({ game, restart, main }: { game: Game; restart: () => void; main?: boolean }) {
  const [sure, setSure] = useState(false)
  const underway = game.found.length > 0 && !game.done
  return sure
    ? <div className="confirm"><p>This ends your current game.</p><button id="keep" onClick={() => setSure(false)}>Keep it</button><button id="start" className="main" onClick={restart}>Start over</button></div>
    : <button id="new" className={main ? 'main' : 'plain'} onClick={() => underway ? setSure(true) : restart()}>New game</button>
}

/** The daily board's matches so far, with an empty place for each one left. */
function FoundList({ found, theme }: { found: Triple[]; theme: Theme }) {
  const list = useRef<HTMLOListElement>(null)
  const before = useRef(found.length)
  // A new match flies from its cards on the board to its place here.
  useLayoutEffect(() => {
    const added = found.length > before.current
    before.current = found.length
    if (!added || matchMedia('(prefers-reduced-motion:reduce)').matches) return
    const lifted = '0 1px 3px rgb(0 0 0/.45)' // drawn at the tile's size, so it grows with it
    const tiles = list.current!.children[found.length - 1]!.children
    found.at(-1)!.forEach((card, i) => {
      const from = document.querySelector(`[data-card="${card}"]`)?.getBoundingClientRect()
      const tile = tiles[i]!
      const to = tile.getBoundingClientRect()
      if (!from) return
      const x = from.x + from.width / 2 - to.x - to.width / 2
      const y = from.y + from.height / 2 - to.y - to.height / 2
      const size = from.width / to.width
      tile.animate([
        { transform: `translate(${x}px,${y}px) scale(${size * 0.9})`, boxShadow: lifted },
        { transform: `translate(${x * 0.45}px,${y * 0.55}px) scale(${size * 0.5})`, boxShadow: lifted, offset: 0.5 },
        { transform: 'none', boxShadow: '0 0 0 transparent' },
      ], { duration: 520, delay: i * 60, easing: 'ease-in-out', fill: 'backwards' })
    })
  }, [found.length])
  return (
    <ol ref={list} className="finds" aria-label="Matches found">
      {Array.from({ length: DAILY_MATCHES }, (_, i) => {
        const t = found[i]
        return <li key={i} aria-label={t ? t.map(c => describe(c, theme)).join(', ') : 'Not found yet'}>{(t ?? [0, 1, 2]).map(c => <span key={c}>{t && <Symbols card={c} />}</span>)}</li>
      })}
    </ol>
  )
}

/** Shown each time the game is opened. The clock does not run here. */
function Start({ games, times, history, theme, today, streak, players, setPlayers, covered, onPlay, onOpen }: {
  games: Save['games']; times: Save['times']; history: Finish[]; theme: Theme; today: string; streak: number; players: 1 | 2; setPlayers: (n: 1 | 2) => void; covered: boolean
  onPlay: (m: Mode) => void; onOpen: (p: Panel) => void
}) {
  const status = (m: Mode): [string, string] => {
    const g = games[m]
    const time = clock(times[m])
    const best = bestOf(history, m)
    const [far, rest] = progress(g, times[m])
    if (m === 'two') return underway(g, times[m]) ? [`Continue: ${far}`, rest] : ['Highest score wins', 'Share the phone']
    if (m === 'daily') {
      const run = streak > 0 ? `${streak}-day streak` : ''
      if (g.day === today && g.done) return [`Solved in ${time}`, run]
      if (g.day === today && underway(g, times[m])) return [`Continue: ${far}`, run]
      return [dayShort.format(dateOf(today)), run || `Find all ${DAILY_MATCHES} matches`]
    }
    if (underway(g, times[m])) return [`Continue: ${far}`, rest]
    return [m === 'sprint' ? `${SPRINT_MS / 1000} seconds` : 'Clear the deck', best ? `Best ${result(best)}` : m === 'sprint' ? 'Find all you can' : 'No best time yet']
  }
  return (
    <section className="start" aria-label="Start" {...(covered ? { inert: '' } : {})}>
      <h1>{NAME}</h1>
      <div className="modes">
        {HOME_MODES.map((card, i) => {
          const m = card === 'classic' && players === 2 ? 'two' : card
          const [one, two] = status(m)
          const play = <button key={card} id={`play-${m}`} onClick={() => onPlay(m)}>
            <Symbols card={[0, 40, 80][i]!} />
            <span><strong>{NAMES[card]}</strong><small>{one}</small><small>{two}</small></span>
          </button>
          return card !== 'classic' ? play : <div key={card} className="with-players">
            {play}
            <div className="players" role="group" aria-label="Players">
              {([1, 2] as const).map(n => <button key={n} id={`players-${n}`} aria-pressed={players === n} aria-label={plural(n, 'player')} onClick={() => setPlayers(n)}><People n={n} /></button>)}
            </div>
          </div>
        })}
      </div>
      <div className="more">
        <button id="start-history" onClick={() => onOpen('history')}>Past games</button>
        <button id="start-help" onClick={() => onOpen('help')}>Rules</button>
        <button id="start-colours" onClick={() => onOpen('colours')}>Colours</button>
      </div>
    </section>
  )
}

const People = ({ n }: { n: 1 | 2 }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    {n === 1
      ? <path d="M12 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM5 20c0-4 3-6 7-6s7 2 7 6" />
      : <path d="M8 11a3.2 3.2 0 1 0 0-6.4A3.2 3.2 0 0 0 8 11ZM1.5 20c0-4 2.7-6 6.5-6s6.5 2 6.5 6M16 11a3.2 3.2 0 1 0-1-6.2M17.5 14.2c3 .5 5 2.5 5 5.8" />}
  </svg>
)

/** What two players decide as a game starts. The menu has the same, to change it later. */
const Choose = ({ two, act }: { two: Choices; act: (a: Action) => void }) => {
  const choose = (choice: Partial<Choices>) => act({ type: 'choose', choice })
  return <>
    <div className="tabs seats" role="group" aria-label="Where you sit">
      <button id="across" aria-pressed={!two.beside} onClick={() => choose({ beside: false })}>Face to face</button>
      <button id="beside" aria-pressed={two.beside} onClick={() => choose({ beside: true })}>Side by side</button>
    </div>
    <button id="penalty" className="toggle" role="switch" aria-checked={two.penalty} onClick={() => choose({ penalty: !two.penalty })}>−1 for wrong picks<i /></button>
  </>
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

function Menu({ game, theme, themeId, setThemeId, showTime, setShowTime, restart, goHome, act, onOpen, onClose }: {
  game: Game; theme: Theme; themeId: string; setThemeId: (id: string) => void
  showTime: boolean; setShowTime: (on: boolean) => void; restart: () => void; goHome: () => void; act: (a: Action) => void; onOpen: (p: Panel) => void; onClose: () => void
}) {
  return (
    <Sheet title={NAME} tall onClose={onClose}>
      {game.mode !== 'daily' && <NewGame game={game} restart={restart} main />}
      <div className="pair three">
        <button id="home" className="plain" onClick={goHome}>Home</button>
        <button id="history" className="plain" onClick={() => onOpen('history')}>Past games</button>
        <button id="help" className="plain" onClick={() => onOpen('help')}>Rules</button>
      </div>
      <h3>Colours</h3>
      <Themes {...{ themeId, setThemeId }} />
      {game.two ? <Choose two={game.two} act={act} /> : <button id="time" className="toggle" role="switch" aria-checked={showTime} onClick={() => setShowTime(!showTime)}>Show the time<i /></button>}
    </Sheet>
  )
}

const day = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })
const dayShort = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' })
const hour = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' })

/** When the scores were last backed up, or the button to start. */
function BackupStatus({ backup, onBackup }: { backup: BackupState; onBackup: () => void }) {
  const when = backup.at !== null && `${dayShort.format(backup.at)}, ${hour.format(backup.at)}`
  if (!backup.on) return <>
    {when && <p>Automatic backup stopped because the passphrase changed.</p>}
    <button id="backup" className="plain" onClick={onBackup}>Turn on automatic backup</button>
  </>
  const waiting = backup.pending && backup.failed
  return <p className="backed" role="status">{when
    ? waiting ? `Last backed up ${when}. Will try again.` : `Backed up ${when}`
    : waiting ? 'Not backed up yet. Will try again.' : 'Backing up…'}</p>
}

function SignIn({ onSignIn, onDone, onClose }: { onSignIn: (passphrase: string) => Promise<void>; onDone: () => void; onClose: () => void }) {
  const [passphrase, setPassphrase] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const shown = useRef(true)
  useEffect(() => { shown.current = true; return () => { shown.current = false } }, [])
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await onSignIn(passphrase.trim())
      if (shown.current) onDone()
    } catch (err) {
      setError(err instanceof BackupError ? err.message : 'Couldn’t reach the backup server. Check your connection.')
      setBusy(false)
    }
  }
  return (
    <Sheet title="Automatic backup" keep={passphrase !== ''} onClose={onClose}>
      <p>Every game you finish and your Daily streak will be saved to your server, and any missing here will come back. You only need to enter the passphrase once.</p>
      <form onSubmit={submit}>
        <label htmlFor="passphrase">Passphrase</label>
        <input id="passphrase" type="password" autoComplete="current-password" required value={passphrase} onChange={e => setPassphrase(e.target.value)} />
        {error && <p role="alert">{error}</p>}
        <button id="sign-in" className="main" disabled={busy}>{busy ? 'Connecting…' : 'Turn on'}</button>
      </form>
    </Sheet>
  )
}

function History({ games: every, start, backup, onBackup, onDelete, onClose }: { games: Finish[]; start: Mode; backup: BackupState; onBackup: () => void; onDelete: (ids: string[]) => void; onClose: () => void }) {
  const [mode, setMode] = useState(start)
  const games = every.filter(g => modeOf(g) === mode)
  const best = bestOf(every, mode)
  const [editing, setEditing] = useState(false)
  const [picked, setPicked] = useState<string[]>([])
  const all = picked.length === games.length
  const edit = editing && games.length > 0
  const toggle = (id: string) => setPicked(picked.includes(id) ? picked.filter(x => x !== id) : [...picked, id])
  const remove = () => {
    onDelete(picked)
    setPicked([])
    setEditing(false)
  }
  return (
    <Sheet title="Past games" tall cap={edit ? 'editing' : 'games'} onClose={onClose}
      action={games.length > 0 && <button id="edit" className="link" onClick={() => { setEditing(!edit); setPicked([]) }}>{edit ? 'Cancel' : 'Edit'}</button>}
      top={<div className="tabs" role="group" aria-label="Mode">
        {MODES.map(m => <button key={m} id={`past-${m}`} aria-pressed={m === mode} onClick={() => { setMode(m); setEditing(false); setPicked([]) }}>{NAMES[m]}</button>)}
      </div>}
      foot={edit && <button id="delete" className="main danger" disabled={picked.length === 0} onClick={remove}>{picked.length ? `Delete ${picked.length} game${picked.length > 1 ? 's' : ''}` : 'Delete'}</button>}>
      {best && !edit && <p>{mode === 'sprint' ? 'Best sprint' : 'Best without hints'}: <strong>{result(best)}</strong></p>}
      {games.length === 0 ? <p>Each {mode === 'classic' ? 'game' : mode === 'two' ? 'two player game' : mode} you finish will be listed here with its {mode === 'sprint' ? 'matches' : mode === 'two' ? 'scores' : 'time'}.</p> : (
        <ol className="games">
          {edit && <li><button id="pick-all" className="pick" role="checkbox" aria-checked={all} onClick={() => setPicked(all ? [] : games.map(g => g.id))}><Box />Select all</button></li>}
          {games.map(g => {
            const row = <>
              <span>{day.format(g.at)}<small>{hour.format(g.at)}{g.hints > 0 && `, ${g.hints} hint${g.hints > 1 ? 's' : ''}`}</small></span>
              <b>{g === best && <Medal />}{g.scores ? <Scores scores={g.scores} names={g.names} /> : result(g)}</b>
            </>
            return <li key={g.id}>{edit
              ? <button className="pick" role="checkbox" aria-checked={picked.includes(g.id)} onClick={() => toggle(g.id)}><Box />{row}</button>
              : row}</li>
          })}
        </ol>
      )}
      {!edit && API_URL && <BackupStatus {...{ backup, onBackup }} />}
    </Sheet>
  )
}

const Box = () => <svg className="box" viewBox="0 0 24 24" aria-hidden="true"><rect x="1.5" y="1.5" width="21" height="21" rx="6" /><path d="m6.5 12.5 4 4 7-8.5" /></svg>

const Medal = () => (
  <svg className="medal" viewBox="0 0 24 24" role="img" aria-label="Best">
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
    <Sheet title="Rules" cap="text" onClose={onClose}>
      <p>Pick three cards that match. Check number, shape, colour and fill one at a time: each must be the same on all three cards, or different on all three.</p>
      {row([id(0, 0, 0, 0), id(1, 0, 1, 0), id(2, 0, 2, 0)])}
      <p><strong>A match.</strong> Shape and fill are the same. Number and colour all differ.</p>
      {row([id(1, 1, 0, 0), id(1, 1, 0, 2), id(1, 2, 0, 1)])}
      <p><strong>Not a match.</strong> Two are ovals and one is a squiggle.</p>
      <p><strong>Classic.</strong> Clear the whole deck. If a deal has no match, extra cards are added for you.</p>
      <p><strong>Two players.</strong> Sit across from each other with the phone flat between you, or side by side. When you see a match, tap your hand, then pick the three cards within {CALL_MS / 1000} seconds. Each match is a point, and the most points when the cards run out wins. A wrong pick or running out of time ends your turn. You can choose to make either cost a point too, but a score never goes below 0. Sprint and Daily are for one player, or for two working together.</p>
      <p><strong>Sprint.</strong> Find as many matches as you can in {SPRINT_MS / 1000} seconds. A wrong pick takes {PENALTY.miss / 1000} seconds off the clock, and a hint takes {PENALTY.hint / 1000}.</p>
      <p><strong>Daily.</strong> One board a day, the same for everyone. Find the {DAILY_MATCHES} matches hidden in it. The cards stay put, and a card can be in more than one match.</p>
    </Sheet>
  )
}
