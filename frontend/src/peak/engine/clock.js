// Clock arithmetic for a definition's day. Pure; imports util.js only, so it is safe at any
// module's top level. A "day" here is the waking day of one weekday: it starts at wake-up and runs
// 24 hours, so the night's sleep is its last block and seven of them make the 168 hours of a week.
import { toMin, pad, key, TIME } from '../util.js'

export const DAY = 1440
export const mod = m => ((m % DAY) + DAY) % DAY
export const hhmm = m => pad(Math.floor(mod(m) / 60)) + ':' + pad(mod(m) % 60)
const isTime = t => typeof t === 'string' && TIME.test(t) && +t.slice(0, 2) < 24 && +t.slice(3) < 60
const fin = v => typeof v === 'number' && Number.isFinite(v)
const obj = x => (x && typeof x === 'object' && !Array.isArray(x) ? x : {})

/** The sleep trade running on a date ('YYYY-MM-DD', default today), or null: a trade counts up to
    and including its `until` date. */
export function tradeOn(def, day) {
  const t = obj(obj(def).sleep).trade
  if (!t || !fin(t.hours) || typeof t.until !== 'string') return null
  return (day || key(new Date())) <= t.until ? t : null
}

/** The night a definition plans for a date: {wake, bed, hours, minutes, trade}. The wake time is
    the anchor; a running trade keeps it and moves bed later. null without sleep times. */
export function nightOf(def, day) {
  const s = obj(obj(def).sleep)
  if (!isTime(s.wake) || !isTime(s.bed)) return null
  const t = tradeOn(def, day), minutes = t ? Math.round(t.hours * 60) : mod(toMin(s.wake) - toMin(s.bed))
  return {wake: s.wake, bed: t ? hhmm(toMin(s.wake) - minutes) : s.bed, hours: minutes / 60, minutes, trade: !!t}
}

/** Minutes after wake-up for a clock time on a definition's day. */
export function relTo(wake, at) { return mod(toMin(at) - toMin(wake)) }

// ids of the meals of a day, by how many there are; breakfast, lunch and dinner are the steps
// Today already has, `snack` (mid-afternoon) and `snack2` (mid-morning) are the fourth and fifth
export const MEAL_IDS = ['breakfast', 'snack2', 'lunch', 'snack', 'dinner']
const MEAL_SETS = {2: ['lunch', 'dinner'], 3: ['breakfast', 'lunch', 'dinner'], 4: ['breakfast', 'lunch', 'snack', 'dinner'], 5: ['breakfast', 'snack2', 'lunch', 'snack', 'dinner']}
// minutes after wake-up, and how long each takes; the three main ones are where Today has always put them
const MEAL_AT = {breakfast: [30, 20], snack2: [180, 15], lunch: [330, 30], snack: [510, 15], dinner: [690, 30]}
const MEAL_T = {breakfast: 'Breakfast', snack2: 'Second breakfast', lunch: 'Lunch', snack: 'Afternoon meal', dinner: 'Dinner'}

/** The focus blocks a definition plans for a weekday: [{id: 'focus' | 'focus2', at, minutes}].
    With work days in the definition they belong to the work days; without, to every day. */
export function focusOf(def, dow) {
  const d = obj(obj(def).day), w = d.work
  if (w && Array.isArray(w.days) && w.days.length && !w.days.includes(dow)) return []
  return (Array.isArray(d.focus) ? d.focus : []).filter(b => b && isTime(b.at) && fin(b.minutes)).slice(0, 2)
    .map((b, i) => ({id: i ? 'focus2' : 'focus', at: b.at, minutes: b.minutes}))
}

/** The meals of a weekday: [{id, t, at: 'HH:MM', minutes}] for food.meals of them (3 when it is not
    set), at fixed times after waking. A meal never lands inside training, a focus block or the
    reading block: breakfast follows a morning session (15 minutes after it ends), a meal that
    would fall inside training starts 15 minutes after it, and one that would fall inside a focus
    or reading block starts as it ends. */
export function mealsOf(def, dow, day) {
  const d = obj(def), n = nightOf(d, day)
  if (!n) return []
  const count = Number.isInteger(obj(d.food).meals) && MEAL_SETS[d.food.meals] ? d.food.meals : 3
  const t = obj(d.train), trains = Array.isArray(t.days) && t.days.includes(dow) && isTime(t.at) && fin(t.minutes)
  const tA = trains ? relTo(n.wake, t.at) : -1, tB = trains ? tA + t.minutes : -1
  // [start, end, gap after] in minutes after waking
  const busy = focusOf(d, dow).map(b => [relTo(n.wake, b.at), relTo(n.wake, b.at) + b.minutes, 0])
  const r = obj(d.day).read
  if (r && isTime(r.at) && fin(r.minutes)) busy.push([relTo(n.wake, r.at), relTo(n.wake, r.at) + r.minutes, 0])
  if (trains) busy.push([tA, tB, 15])
  busy.sort((x, y) => x[0] - y[0])
  return MEAL_SETS[count].map(id => {
    let [a, minutes] = MEAL_AT[id]
    if (trains && id === 'breakfast' && tA < 180) a = tB + 15
    for (const [s, e, gap] of busy) if (a < e && s < a + minutes) a = e + gap
    return {id, t: MEAL_T[id], at: hhmm(toMin(n.wake) + a), minutes}
  })
}
