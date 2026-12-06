import { EXDB } from './exercises-data.js'

// A few names carry a degree sign that was decoded with the wrong charset upstream ("45в°").
EXDB.forEach(e => { if (e.n.includes('в°')) e.n = e.n.replace('в°', '°') })

export { EXDB }
export const EXIDX = {}
EXDB.forEach(e => { EXIDX[e.id] = e })
export const BODYPARTS = [...new Set(EXDB.map(e => e.bp))].sort()

// Equipment options present in a given list of exercises, most common first.
// Deriving them from the *already filtered* list keeps the chip row short and means
// every body-part × equipment combination on screen has results behind it.
export function equipmentOf(list) {
  const c = {}
  list.forEach(e => { if (e.eq) c[e.eq] = (c[e.eq] || 0) + 1 })
  return Object.keys(c).sort((a, b) => c[b] - c[a] || (a < b ? -1 : 1))
}

export { imgSrc, gifSrc } from './media-src.js'

// Cardio exercises log time + speed instead of weight × reps.
export const isCardio = idOrEx => (typeof idOrEx === 'string' ? EXIDX[idOrEx] : idOrEx)?.bp === 'cardio'

// An id that resolves to nothing (state saved against a different exercise dataset) still
// has to render. A placeholder keeps it visible instead of taking the view down on `ex.n`.
export const exOr = id => EXIDX[id] ||
  { id, n: 'Unknown exercise', bp: '', tg: '', eq: '', sm: [], st: [], missing: true }
