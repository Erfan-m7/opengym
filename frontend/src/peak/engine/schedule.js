// One definition, laid out in time. Pure functions of (definition, person): nothing here reads or
// writes the state, so simulation and the real day (peak/char.js dayPlan) lay out the same week.
//
//   scheduleFor(config, person, dow, {day}) → the blocks of one weekday, in order from wake-up
//   weekSchedule(config, person, {from})    → the seven days from a date, each with its blocks
//   weekBudget(config, person, {from})      → where the 168 hours go, and what does not fit
//
// A "day" is the waking day of a weekday: it starts at wake-up and runs 24 hours, so the night's
// sleep is its last block (engine/clock.js). Blocks come from two places: this module lays out
// what no built area owns yet (work and the commute for Career, the reading block for Learning),
// and every registered area adds its own through its blocks() face (engine/areas/base.js).
//
// A sleep trade (config.sleep.trade) shortens the night up to and including its `until` date. A
// pure function cannot know today's date, so pass {day} (scheduleFor) or {from} (the week); when
// neither is given the date is today's.
import { toMin, key, addDays, fromKey } from '../util.js'
import { AREAS } from './areas/index.js'
import { normProfile, isTime } from './person.js'
import { DAY, mod, hhmm, nightOf, relTo } from './clock.js'

export const KINDS = ['sleep', 'work', 'commute', 'train', 'meal', 'focus', 'read', 'routine', 'step']
// what can be done inside the working day without it being a clash: the hour still belongs to work
const INSIDE_WORK = ['focus', 'meal', 'read', 'routine', 'step']

const obj = x => (x && typeof x === 'object' && !Array.isArray(x) ? x : {})
const fin = v => typeof v === 'number' && Number.isFinite(v)
const on = (config, id) => !!obj(obj(config.areas)[id]).on
const hours = m => Math.round(m / 60 * 100) / 100

// work and both commutes on a work day; the reading block every day
function ownBlocks(config, p, dow) {
  const out = [], w = obj(config.day).work, r = obj(config.day).read
  if (w && Array.isArray(w.days) && w.days.includes(dow) && isTime(w.start) && isTime(w.end)) {
    const fixed = p.work.kind !== 'flexible', c = p.work.kind === 'none' ? 0 : p.work.commute
    const row = (id, t, kind, at, minutes) => out.push(Object.assign({id, area: 'career', kind, t, at, minutes}, fixed ? {fixed: true} : null))
    if (c > 0) row('commute', 'Commute', 'commute', hhmm(toMin(w.start) - c), c)
    row('work', 'Work', 'work', w.start, mod(toMin(w.end) - toMin(w.start)))
    if (c > 0) row('commute2', 'Commute home', 'commute', w.end, c)
  }
  if (r && isTime(r.at) && fin(r.minutes) && r.minutes > 0) {
    out.push({id: 'read', area: on(config, 'learning') ? 'learning' : 'focus', kind: 'read', t: 'Read', at: r.at, minutes: r.minutes})
  }
  return out
}

// an area's block made safe: a known kind, a real time or none, whole minutes inside a day
function clean(b, areaId) {
  if (!b || typeof b !== 'object' || typeof b.id !== 'string' || !b.id || !fin(b.minutes) || b.minutes <= 0) return null
  const out = {
    id: b.id.slice(0, 24), area: areaId,
    kind: KINDS.includes(b.kind) ? b.kind : 'step',
    t: typeof b.t === 'string' && b.t ? b.t.slice(0, 60) : b.id,
    at: isTime(b.at) ? b.at : null,
    minutes: Math.min(DAY, Math.round(b.minutes)),
  }
  if (b.fixed) out.fixed = true
  return out
}

/** The blocks of one weekday (0 = Sunday), in order from wake-up, the night's sleep last:
      [{id, area, kind, t, at: 'HH:MM' | null, minutes, fixed?}]
    kind is one of KINDS; `at: null` is time to find somewhere in the day (they come last);
    `fixed` marks what cannot move (work and the commute on fixed or shift hours).
    opts.day ('YYYY-MM-DD') is the date it is for: a sleep trade applies up to its end date.
    Nothing is resolved here: two blocks may overlap, and weekBudget() reports it. */
export function scheduleFor(config, person, dow, {day} = {}) {
  const cfg = obj(config), p = normProfile(person), night = nightOf(cfg, day)
  if (!night || !Number.isInteger(dow) || dow < 0 || dow > 6) return []
  const out = ownBlocks(cfg, p, dow)
  for (const a of AREAS) {
    let list = []
    try { list = a.blocks(cfg, dow, p, {day}) } catch { /* a faulty area claims no time rather than breaking the day */ }
    for (const b of Array.isArray(list) ? list : []) {
      const c = clean(b, a.id)
      if (c) out.push(c)
    }
  }
  const rel = b => (b.at === null ? DAY + 1 : b.kind === 'sleep' ? DAY : relTo(night.wake, b.at))
  return out.map((b, i) => [b, i]).sort((x, y) => rel(x[0]) - rel(y[0]) || x[1] - y[1]).map(x => x[0])
}

/** The schedule of a calendar date. */
export function scheduleOn(config, person, day) {
  return scheduleFor(config, person, fromKey(day).getDay(), {day})
}

/** Seven days from a date (default today): [{dow, day, blocks}]. */
export function weekSchedule(config, person, {from} = {}) {
  const d0 = fromKey(from || key(new Date()))
  return [0, 1, 2, 3, 4, 5, 6].map(i => {
    const d = addDays(d0, i), day = key(d)
    return {dow: d.getDay(), day, blocks: scheduleFor(config, person, d.getDay(), {day})}
  })
}

// objective → the areas it puts first
const OBJ_AREAS = {
  lean: ['fuel', 'train'], muscle: ['train', 'fuel'], strength: ['train'], fitness: ['train'], mind: ['focus', 'learning'],
  sleep: ['sleep'], mood: ['mood'], social: ['people', 'community'], career: ['career', 'focus', 'learning'],
}

/** Every area id in the order the week is paid out: sleep, then the areas of the person's ranked
    objectives, then the ones the definition works on, then the rest in display order. */
export function areaOrder(config, person) {
  const cfg = obj(config), p = normProfile(person), idn = obj(cfg.identity)
  const ids = AREAS.map(a => a.id)
  const list = ['sleep'].concat(
    p.objectives.flatMap(o => OBJ_AREAS[o] || []),
    Array.isArray(idn.areas) ? idn.areas : [],
    ids.filter(id => on(cfg, id)),
    ids,
  )
  return [...new Set(list)].filter(id => ids.includes(id))
}

/** Where the week goes. Each day is paid out in order: sleep first, then work, the commute and
    anything else fixed, then the rest by areaOrder(). A minute belongs to one block only.
      {total: 168,
       byArea: {[areaId]: hours it holds},        with `free`, these add up to 168
       asked:  {[areaId]: hours its blocks ask for},
       fixed:  hours in fixed blocks, free: hours nobody claimed,
       over:   hours asked for that the week does not have (lost to a clash, or no room left), or 0
       days:   [{dow, day, free}],                Sunday first
       clashes: [{dow, a, b, minutes, areaA, areaB}]}   a held the time, b wanted it
    Overlaps are reported, not resolved. Focus, meals, reading and short steps inside work hours are
    not clashes: that time stays with work. opts.from is the first date of the week (default today). */
export function weekBudget(config, person, {from} = {}) {
  const cfg = obj(config), p = normProfile(person), order = areaOrder(cfg, p)
  const mins = {}, asked = {}, clashes = [], days = []
  let fixed = 0, free = 0, over = 0
  const rank = b => (b.kind === 'sleep' ? 0 : b.kind === 'work' || b.kind === 'commute' || b.fixed ? 1 : 2 + order.indexOf(b.area))
  for (const {dow, day, blocks} of weekSchedule(cfg, p, {from})) {
    const night = nightOf(cfg, day), owner = new Array(DAY).fill(null)
    let left = DAY
    const pay = blocks.map((b, i) => [b, i]).sort((x, y) => rank(x[0]) - rank(y[0]) || x[1] - y[1]).map(x => x[0])
    const clash = (a, b) => {
      let c = clashes.find(x => x.dow === dow && x.a === a.id && x.b === b.id)
      if (!c) clashes.push(c = {dow, a: a.id, b: b.id, minutes: 0, areaA: a.area, areaB: b.area})
      c.minutes++
      over++
    }
    for (const b of pay) {
      asked[b.area] = (asked[b.area] || 0) + b.minutes
      if (b.at === null) continue
      const start = night ? relTo(night.wake, b.at) : toMin(b.at)
      let got = 0
      for (let i = 0; i < b.minutes; i++) {
        const m = (start + i) % DAY, o = owner[m]
        if (!o) {
          owner[m] = b
          got++
        } else if (!(o.kind === 'work' && INSIDE_WORK.includes(b.kind))) clash(o, b)
      }
      mins[b.area] = (mins[b.area] || 0) + got
      left -= got
      if (b.fixed) fixed += got
    }
    // time to find anywhere in the day: from what is left, in the same order
    for (const b of pay) {
      if (b.at !== null) continue
      const got = Math.min(b.minutes, left)
      mins[b.area] = (mins[b.area] || 0) + got
      left -= got
      over += b.minutes - got
    }
    free += left
    days.push({dow, day, free: hours(left)})
  }
  const byArea = {}, askedH = {}
  for (const id of order) {
    if (mins[id]) byArea[id] = hours(mins[id])
    if (asked[id]) askedH[id] = hours(asked[id])
  }
  return {
    total: 168, byArea, asked: askedH, fixed: hours(fixed), free: hours(free), over: over ? hours(over) : 0,
    days: days.sort((a, b) => a.dow - b.dow), clashes,
    minutes: {byArea: mins, free},
  }
}
