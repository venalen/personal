export type Theme = {
  id: string
  name: string
  dark?: boolean
  /** Behind everything. `scene` is an optional picture drawn over it. */
  bg: string
  scene?: string
  /** Text, icons and the ring around picked cards. */
  ink: string
  ring?: string
  card: string
  /** Text on a card, where the theme's ink would not show. */
  cardInk?: string
  /** See-through cards with a bright rim. */
  glass?: boolean
  sheet: string
  /** Symbol colours, told apart by name for screen readers. */
  colors: [string, string, string]
  names: [string, string, string]
}

/** The two players' colours: blue and orange, unlike any symbol, light on dark themes. */
export const PLAYERS = ['Blue', 'Orange'] as const
export const playerColors = (t: Theme) => t.dark
  ? { p0: '#7fc4ff', p1: '#ffb45e', on: '#14202b' }
  : { p0: '#1f5fa8', p1: t.id === 'marigold' ? '#a84a00' : '#c4600c', on: '#ffffff' }

const RGP: [string, string, string] = ['red', 'green', 'purple']
const blob = (at: string, size: string, color: string) => `radial-gradient(${size} at ${at},${color} 0 52%,transparent 74%)`

export const THEMES: Theme[] = [
  { id: 'paper', name: 'Paper', bg: '#e6d8bd', ink: '#3b2f21', card: '#fffdf8', sheet: '#f5ecd9', colors: ['#c2412f', '#3d7a50', '#8050cc'], names: RGP },
  { id: 'marigold', name: 'Marigold', bg: '#ffc93c', ink: '#2b1d0e', card: '#fffdf7', sheet: '#fff6dc', colors: ['#e03a2b', '#1b8055', '#9a4fd0'], names: RGP },
  { id: 'lagoon', name: 'Lagoon', dark: true, bg: '#0b5563', ink: '#f2fbfa', ring: '#ffc93c', card: '#fbfaf4', cardInk: '#0b3a44', sheet: '#0e6474', colors: ['#d93f30', '#218a4f', '#934bc8'], names: RGP },
  { id: 'blossom', name: 'Blossom', bg: '#f6b3c2', ink: '#3b1226', card: '#fffafa', sheet: '#ffe6ec', colors: ['#d81e5b', '#12897b', '#8a50d6'], names: ['pink', 'teal', 'purple'] },
  { id: 'midnight', name: 'Midnight', dark: true, bg: '#14122b', ink: '#f1efff', card: '#262347', sheet: '#201d3d', colors: ['#ff7262', '#b5a6dc', '#ffe08a'], names: ['coral', 'lilac', 'cream'] },
  { id: 'plain', name: 'Plain', bg: '#ffffff', ink: '#16161a', card: '#f1f1ee', sheet: '#ffffff', colors: ['#d7263d', '#15866f', '#954ccb'], names: RGP },
  {
    id: 'glass-light', name: 'Glass light', glass: true, bg: '#d5e3ee', ink: '#1a2733', card: 'rgb(255 255 255 / .52)', sheet: '#f3f8fb',
    scene: [blob('12% 18%', '34vmax 30vmax', '#9fd0ea'), blob('88% 78%', '36vmax 34vmax', '#f3c3b4'), blob('62% 8%', '24vmax 20vmax', '#f6e3b0'), blob('30% 96%', '30vmax 24vmax', '#b9dcc6')].join(),
    colors: ['#c92a35', '#0f7350', '#9a4fd0'], names: RGP,
  },
  {
    id: 'glass-dark', name: 'Glass dark', dark: true, glass: true, bg: '#10161f', ink: '#eef4fa', card: 'rgb(255 255 255 / .1)', sheet: '#1c2530',
    scene: [blob('10% 16%', '34vmax 30vmax', '#123d4f'), blob('90% 82%', '36vmax 34vmax', '#45273c'), blob('64% 6%', '24vmax 20vmax', '#262d57'), blob('30% 98%', '30vmax 24vmax', '#183d35')].join(),
    colors: ['#ff8a84', '#63d69b', '#b48cff'], names: RGP,
  },
]

/** High contrast was removed, and Plain is the nearest. Anything else unknown,
    including the old Automatic, gets the first theme. */
export function resolveTheme(id: string): Theme {
  const wanted = id === 'clear' ? 'plain' : id
  return THEMES.find(t => t.id === wanted) ?? THEMES[0]!
}
