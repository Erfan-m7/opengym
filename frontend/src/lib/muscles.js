// Muscle data plus the one helper that needs the exercise dataset. Importing this module
// pulls in lib/exercises.js (888 KB), so only the Gym chunk should; everything else takes
// what it needs from lib/muscle-map.js.
import { EXIDX } from './exercises.js'
import { musclesOf } from './muscle-map.js'

export { MUSCLES, INERT, MUSCLE_NAME, musclesOf, levelsOf, rankOf } from './muscle-map.js'

/**
 * Training load per muscle, in "effective sets".
 * `items` is [{ id, sets }] — sets being a count, so a 4×8 bench press weighs four
 * times a single set. Volume in kg is deliberately not used: 100 kg of leg press
 * against 12 kg of lateral raise says nothing about which muscle worked harder.
 */
export function loadOf(items) {
  const load = {}
  items.forEach(({ id, sets }) => {
    if (!sets) return
    const m = musclesOf(EXIDX[id])
    for (const slug in m) load[slug] = (load[slug] || 0) + m[slug] * sets
  })
  return load
}
