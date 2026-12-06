// What the ten areas written against the interface share (health, learning, comms, ai, career,
// money, home, community, direction, leisure): reading a definition and a person, the checks
// their `paths` use, clock and calendar arithmetic, and reading the logs for a review rule.
//
// Pure. It imports util.js, person.js, clock.js and areas/base.js only, and none of those imports
// an area module, so this file is always evaluated before any area that uses it (the import-cycle
// rule in docs/ARCHITECTURE.md).
import { toMin, key, fromKey, addDays, days } from '../../util.js'
import { cleanText, isTime } from '../person.js'
import { nightOf, hhmm, relTo } from '../clock.js'
import { known } from './base.js'

export const obj = x => (x && typeof x === 'object' && !Array.isArray(x) ? x : {})
export const isObj = x => !!x && typeof x === 'object' && !Array.isArray(x)
export const fin = v => typeof v === 'number' && Number.isFinite(v)
export const rTo = (v, s) => Math.round(v / s) * s
export const r1 = v => Math.round(v * 10) / 10
export const r2 = v => Math.round(v * 100) / 100
export const n3 = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
export const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`
export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
// hours as text: 3 → "3 h", 1.5 → "1 h 30"
export const hTxt = h => { const m = Math.round(h * 60); return m % 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}` : `${m / 60} h` }
// minutes as text: 45 → "45 minutes", 90 → "1 h 30"
export const mTxt = m => (m < 60 ? plural(m, 'minute') : hTxt(m / 60))

/* ---------- reading a definition and a person ---------- */

/** An area's own part of a definition: def.areas[id], or {}. */
export const part = (def, id) => obj(obj(obj(def).areas)[id])
/** Is the engine working on this area in the definition? */
export const isOn = (def, id) => part(def, id).on === true
/** The op that switches an area on, when it is off: what starting most plays begins with. */
export const turnOn = (def, id) => (isOn(def, id) ? [] : [{path: `areas.${id}.on`, to: true}])
/** What the person told the engine for one area (their answers over the modelDefs' defaults). */
export const told = (person, id) => known(person, id)
/** A stored value when it has the right shape, else the fallback. */
export const pick = (v, ok, fallback) => (ok(v) ? v : fallback)
export const isDow = d => Number.isInteger(d) && d >= 0 && d <= 6
export const isBool = v => typeof v === 'boolean'
export const inRange = (lo, hi) => v => fin(v) && v >= lo && v <= hi

/* ---------- checks: each returns {ok: true, value} or {ok: false, why}; none throws ---------- */

export const yes = value => ({ok: true, value})
export const no = why => ({ok: false, why})
const NOT_NUM = 'That is not a number.'
const NOT_LIST = 'That is not a list.'

/** Free text that will be shown: a string, control characters out, whitespace collapsed, no
    angle brackets, inside its length. The same rule as the identity texts in config.js. */
export function text(v, max, {empty = false} = {}) {
  if (typeof v !== 'string') return no('That is not text.')
  const t = cleanText(v, max + 1)
  if (/[<>]/.test(t)) return no('Plain text only.')
  if (t.length > max) return no(`Too long: ${max} characters at most.`)
  if (!t && !empty) return no('Empty.')
  return yes(t)
}
/** A number on a step inside [lo, hi]; outside it is refused, not pulled in. */
export function num(v, {lo, hi, step = 1}, unit = '') {
  if (!fin(v)) return no(NOT_NUM)
  const x = r2(rTo(v, step))
  return x < lo || x > hi ? no(`Between ${n3(lo)} and ${n3(hi)}${unit ? ' ' + unit : ''}.`) : yes(x)
}
export const bool = v => (typeof v === 'boolean' ? yes(v) : no('On or off.'))
/** A weekday, 0 (Sunday) to 6; with {none: true} null is allowed and means "not planned". */
export function dow(v, {none = false} = {}) {
  if (v === null && none) return yes(null)
  return isDow(v) ? yes(v) : no('Days are numbered 0 (Sunday) to 6.')
}
/** Weekdays, once each, in order. */
export function dows(v, {min = 0} = {}) {
  if (!Array.isArray(v)) return no(NOT_LIST)
  if (v.some(d => !isDow(d))) return no('Days are numbered 0 (Sunday) to 6.')
  const out = [...new Set(v)].sort((a, b) => a - b)
  return out.length < min ? no(`At least ${plural(min, 'day')}.`) : yes(out)
}
/** One of a fixed set of ids. */
export function oneOf(v, ids, what = 'choice') {
  return typeof v === 'string' && ids.includes(v) ? yes(v) : no(`Not a known ${what}.`)
}
// 'H:MM' or 'HH:MM' → 'HH:MM', or '' when it is not a clock time
export function asTime(v) {
  if (typeof v !== 'string') return ''
  const m = /^(\d{1,2}):(\d\d)$/.exec(v.trim()), t = m ? m[1].padStart(2, '0') + ':' + m[2] : ''
  return isTime(t) ? t : ''
}
/** A clock time; with {none: true} null is allowed and means "any free time that day". */
export function time(v, {none = false} = {}) {
  if (v === null && none) return yes(null)
  const t = asTime(v)
  return t ? yes(t) : no('That is not a clock time.')
}
/** A clock time, or '' for "any free time that day" (null is read as ''). A string either way,
    so the area page can edit it as text. */
export function anyTime(v) {
  if (v === null || v === '') return yes('')
  const t = asTime(v)
  return t ? yes(t) : no('A clock time, or empty for any time that day.')
}
/** The weekdays as a choice for the area page, Monday first; with {none: true}, "None" (null) too. */
export const dayOptions = ({none = false} = {}) => () => (none ? [{id: null, t: 'None'}] : []).concat([1, 2, 3, 4, 5, 6, 0].map(d => ({id: d, t: DAY_NAMES[d]})))
/** A real calendar date 'YYYY-MM-DD', or '' when it is not one. */
export function asDate(v) {
  return typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) && key(fromKey(v)) === v && v >= '1900-01-01' && v <= '2200-12-31' ? v : ''
}
/** What a person typed as a date in a model answer: 'YYYY-MM-DD', or 'YYYY-MM' (read as the
    first of that month); '' when it is neither. */
export function readDate(v) {
  const s = typeof v === 'string' ? v.trim() : ''
  return asDate(/^\d{4}-\d\d$/.test(s) ? s + '-01' : s)
}
export function date(v, {none = false} = {}) {
  if (v === null && none) return yes(null)
  return asDate(v) ? yes(v) : no('A date as YYYY-MM-DD.')
}
/** An amount of money in the person's own currency: 0 or more, to the cent. */
export function money(v, max = 10000000) {
  if (!fin(v)) return no(NOT_NUM)
  const x = r2(v)
  return x < 0 || x > max ? no(`Between 0 and ${n3(max)}.`) : yes(x)
}
/** A list of at most `max` items, each through `item(x) → check result`. */
export function list(v, max, item) {
  if (!Array.isArray(v)) return no(NOT_LIST)
  if (v.length > max) return no(`${max} at most.`)
  const out = []
  for (const x of v) {
    const r = item(x)
    if (!r.ok) return r
    out.push(r.value)
  }
  return yes(out)
}

/* ---------- the clock of a definition's day ---------- */

/** The wake-up and bedtime a step or block is placed against: the ones Today passes (ctx.wake,
    ctx.bed), else the definition's night for that date, else 07:00 and 23:00. */
export function times(def, day, ctx) {
  const c = obj(ctx), n = nightOf(def, day || c.day)
  return {wake: isTime(c.wake) ? c.wake : n ? n.wake : '07:00', bed: isTime(c.bed) ? c.bed : n ? n.bed : '23:00'}
}
/** A clock time moved by minutes. */
export const shift = (t, m) => hhmm(toMin(t) + m)
/** Minutes from a to b going forward on the clock. */
export const span = (a, b) => relTo(a, b)

// Named times of day, placed against wake-up and bedtime so they hold for a night-shift worker too.
export const SLOTS = [
  {id: 'morning', t: 'Morning', sub: '45 minutes after waking'},
  {id: 'midday', t: 'Midday', sub: 'After lunch, 6 hours after waking'},
  {id: 'evening', t: 'Evening', sub: '2 hours 30 before bed'},
]
const SLOT_IDS = SLOTS.map(s => s.id)
/** 'HH:MM', or a SLOTS id. */
export function slot(v) {
  if (typeof v === 'string' && SLOT_IDS.includes(v)) return yes(v)
  const t = asTime(v)
  return t ? yes(t) : no('A clock time, or morning, midday or evening.')
}
export const isSlot = v => isTime(v) || SLOT_IDS.includes(v)
/** The clock time of a slot value on a day: a time stays as it is. */
export function slotAt(v, def, day, ctx) {
  if (isTime(v)) return v
  const {wake, bed} = times(def, day, ctx)
  return v === 'morning' ? shift(wake, 45) : v === 'evening' ? shift(bed, -150) : shift(wake, 360)
}
/** Where a block is fixed in the day: a clock time holds its place; a named slot is only a
    suggestion for when, so its minutes are time to find that day (at: null) and cannot clash. */
export const hard = v => (isTime(v) ? v : null)
/** A nominal time for a step with no time of its own: minutes after waking, or before bed. */
export const afterWake = (def, day, ctx, m) => shift(times(def, day, ctx).wake, m)
export const beforeBed = (def, day, ctx, m) => shift(times(def, day, ctx).bed, -m)
export const slotTxt = v => (isTime(v) ? v : (SLOTS.find(s => s.id === v) || {t: String(v)}).t.toLowerCase())

/** The work hours a definition plans for a weekday: {start, end, minutes}, or null on a day off. */
export function workOn(def, dowN) {
  const w = obj(obj(def).day).work
  if (!w || !Array.isArray(w.days) || !w.days.includes(dowN) || !isTime(w.start) || !isTime(w.end)) return null
  return {start: w.start, end: w.end, minutes: span(w.start, w.end)}
}

/** The minutes of a weekly total that fall on one weekday when it is split evenly over `ds`
    (all seven when the list is empty): whole minutes that add up to exactly the total, the
    odd ones going to the first days from Monday. */
export function shareOn(total, ds, dowN) {
  const list = Array.isArray(ds) && ds.length ? ds : [0, 1, 2, 3, 4, 5, 6]
  const order = [1, 2, 3, 4, 5, 6, 0].filter(d => list.includes(d)), i = order.indexOf(dowN)
  if (i < 0 || !fin(total) || total <= 0) return 0
  const t = Math.round(total), base = Math.floor(t / order.length)
  return base + (i < t - base * order.length ? 1 : 0)
}

/* ---------- the calendar ---------- */

/** The date a pure function works from: ctx.today, ctx.day or ctx.now when given, else today's. */
export function today(ctx) {
  const c = obj(ctx)
  if (asDate(c.today)) return c.today
  if (asDate(c.day)) return c.day
  return key(c.now instanceof Date && !Number.isNaN(+c.now) ? c.now : new Date())
}
export const dowOf = day => fromKey(day).getDay()
/** Which occurrence of its weekday in the month a date is: 1 for the first Sunday, and so on. */
export const nthOf = day => Math.ceil(fromKey(day).getDate() / 7)
/** Whole days from one date to another (negative when b is earlier). */
export const daysBetween = (a, b) => Math.round((fromKey(b) - fromKey(a)) / 864e5)
/** Whole calendar months from one date to another, counted down when the day of the month has not come round. */
export function monthsBetween(a, b) {
  const x = fromKey(a), y = fromKey(b)
  return (y.getFullYear() - x.getFullYear()) * 12 + y.getMonth() - x.getMonth() - (y.getDate() < x.getDate() ? 1 : 0)
}
export const monthYear = day => { const d = fromKey(day); return `${MONTHS[d.getMonth()]} ${d.getFullYear()}` }
export const niceDate = day => { const d = fromKey(day); return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}` }
export const WEEKS_PER_MONTH = 52 / 12

/* ---------- the logs, for a review rule ---------- */

/** The n dates ending yesterday, newest first: a review looks at days that are over. */
export const past = (e, n) => days(e, n + 1).slice(1)
/** One day's check-in. */
export const logOf = (state, k) => obj(obj(obj(state).log)[k])
/** One day's ticks: {[stepId]: 'd' | 's'}. */
export const ticksOf = (state, k) => obj(obj(obj(state).done)[k])
/** A day the person used the app: something ticked done, or a check-in answered. */
export const used = (state, k) => Object.values(ticksOf(state, k)).includes('d') || Object.keys(logOf(state, k)).length > 0
/** A day the person ticked at least one step done. A rule that reads ticks counts only these
    days: someone who logs through the check-in alone has not skipped a step by not ticking it. */
export const ticked = (state, k) => Object.values(ticksOf(state, k)).includes('d')
/** The date a review runs for: logs.now when given (a Date or a 'YYYY-MM-DD'), else today. */
export function reviewDay(logs, opts) {
  const o = obj(opts), l = obj(logs)
  for (const v of [o.now, o.day, l.now]) {
    if (v instanceof Date && !Number.isNaN(+v)) return key(v)
    if (asDate(v)) return v
  }
  return key(new Date())
}
/** The person a review reads beside the logs: the engine's, when the logs are a whole state. */
export const personOf = logs => obj(obj(obj(logs).engine).person)
/** The weekday with the most steps ticked done in the last 28 days, other than `not`; null when
    the person ticked nothing. Ties go to the earlier day of the week from Monday. */
export function busiestDow(state, e, not = []) {
  const c = [0, 0, 0, 0, 0, 0, 0]
  for (const k of past(e, 28)) c[dowOf(k)] += Object.values(ticksOf(state, k)).filter(v => v === 'd').length
  const order = [1, 2, 3, 4, 5, 6, 0].filter(d => !not.includes(d)).sort((a, b) => c[b] - c[a])
  return order.length && c[order[0]] > 0 ? order[0] : null
}
/** The last n dates before e that fall on a weekday, newest first. */
export function lastOn(e, dowN, n) {
  const out = []
  for (let i = 1; out.length < n && i <= 7 * n + 7; i++) {
    const k = key(addDays(fromKey(e), -i))
    if (dowOf(k) === dowN) out.push(k)
  }
  return out
}
