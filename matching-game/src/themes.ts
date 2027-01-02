// Each theme needs three symbol colours that differ in lightness as well as hue.
export type Theme = {
  id: string
  name: string
  dark?: boolean
  bg: string
  ink: string
  /** Ring around picked cards, if ink would not show against the card. */
  ring?: string
  card: string
  /** Backs the sheets. */
  sheet: string
  colors: [string, string, string]
  names: [string, string, string]
}

export const THEMES: Theme[] = [
  { id: 'marigold', name: 'Marigold', bg: '#ffc93c', ink: '#2b1d0e', card: '#fffdf7', sheet: '#fff6dc', colors: ['#e8412c', '#7b3fd1', '#33241a'], names: ['red', 'purple', 'brown'] },
  { id: 'lagoon', name: 'Lagoon', dark: true, bg: '#0b5563', ink: '#f2fbfa', ring: '#ffc93c', card: '#fbfaf4', sheet: '#0e6474', colors: ['#e2502f', '#6a35a8', '#dd9a00'], names: ['orange', 'purple', 'gold'] },
  { id: 'blossom', name: 'Blossom', bg: '#f6b3c2', ink: '#3b1226', card: '#fffafa', sheet: '#ffe6ec', colors: ['#d81e5b', '#12897b', '#7a35c9'], names: ['pink', 'teal', 'purple'] },
  { id: 'midnight', name: 'Midnight', dark: true, bg: '#14122b', ink: '#f1efff', card: '#262347', sheet: '#201d3d', colors: ['#ff7262', '#b18cff', '#ffe08a'], names: ['coral', 'lilac', 'cream'] },
  { id: 'plain', name: 'Plain', bg: '#ffffff', ink: '#16161a', card: '#f1f1ee', sheet: '#ffffff', colors: ['#d7263d', '#15866f', '#6b2fb5'], names: ['red', 'green', 'purple'] },
  { id: 'clear', name: 'High contrast', bg: '#d9d9d4', ink: '#000000', card: '#ffffff', sheet: '#f3f3f0', colors: ['#e66a00', '#8f3fd6', '#000000'], names: ['orange', 'purple', 'black'] },
]

/** 'auto' is Marigold by day and Midnight when the phone is in dark mode. */
export function resolveTheme(id: string, dark: boolean): Theme {
  const wanted = id === 'auto' ? (dark ? 'midnight' : 'marigold') : id
  return THEMES.find(t => t.id === wanted) ?? THEMES[0]!
}
