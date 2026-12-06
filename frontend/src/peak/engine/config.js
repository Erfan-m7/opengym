// The definition's schema: every value that can be changed, its bounds and its check.
//
//   PATHS[path] = {label, group, hint, fmt(value) → text, check(value, config, person), options?, area?, form?}
//
// `form` declares the editor of a value that holds an object or a list of objects (the Form shape
// in areas/base.js: {kind: 'record' | 'records', fields: [{id, t, kind, …}], max?, empty?, add?,
// none?, propose?, note?, def?, live?}). It only shapes the input; every save still passes `check`.
// The planner's own forms are at the end of PATHS below (FORMS); an area gives `form` beside its
// value in `paths`.
//
// This is the single safety gate. A manual edit, a planner diff, a tuning step, a review proposal
// and everything Claude returns all pass through PATHS[path].check before they touch a definition
// (checkChanges below; engine/commands.js is the only caller that then applies anything).
//
// The definition ("config") is what engine/plan.js buildPlan() makes, plus what buildConfig() adds:
//
//   {v: 1, built: 'YYYY-MM-DD',
//    food, sleep: {wake, bed, hours, caffeine, trade}, train: {…, program}, day, identity,
//    areas:  {[areaId]: {on, ...that area's own values}}        the eighteen of areas/base.js
//    policy: {deloadPct, stallSessions, adherence, newPerWeek, sleepFloor: {week, night}}
//    layout, why: {[path]: 'one hedged sentence'}}
//
// Areas add their own values without editing this file: an area module lists them in its `paths`
// (see areas/base.js) and they are registered here as `areas.<id>.<key>`; registerPaths() does the
// same by hand.
//
// Imports plan.js (bounds and arithmetic), never the reverse. No state is read or written here.
import { clock, toMin, pad, key, addDays, fromKey, hm } from '../util.js'
import { AREA_IDS, CMKEYS_, SLOTS } from '../store.js'
import { AREA } from '../core.js'
import { GOALS, EQUIPS, LEVELS, GROUPS, ISOLATION, plainName } from '../gymrec.js'
import { normProgram } from '../gym.js'
import { normLayout, TODAY_MODULES, SYSTEM_MODULES, SYSTEM_PAGES } from './layout.js'
import { normProfile, isTime, cleanText, POLICY_BOUNDS, policyDefaults, normPolicy, ENGINE_BOUNDS } from './person.js'
import { PLAN_BOUNDS } from './bounds.js'
import { SPLITS, CARDIO_KINDS, energy, kcalFloor, noDeficit, activityFactor, geo, trainClash, foodDerived, buildPlan } from './plan.js'
import { AREAS, area, onArea, cleanForm } from './areas/base.js'

const PB = PLAN_BOUNDS, POL = POLICY_BOUNDS

/** The sections a definition is shown in, in order. */
export const CONFIG_GROUPS = [
  {id: 'food', t: 'Food'}, {id: 'sleep', t: 'Sleep'}, {id: 'train', t: 'Training'},
  {id: 'day', t: 'Your day'}, {id: 'identity', t: 'Identity'}, {id: 'areas', t: 'Areas'},
  {id: 'policy', t: 'Engine settings'}, {id: 'layout', t: 'Layout'},
]
// the older name
export const PLAN_GROUPS = CONFIG_GROUPS

/* ---------- small helpers ---------- */

const obj = x => (x && typeof x === 'object' && !Array.isArray(x) ? x : {})
const isObj = x => !!x && typeof x === 'object' && !Array.isArray(x)
const mod = m => ((m % 1440) + 1440) % 1440
const hhmm = m => pad(Math.floor(mod(m) / 60)) + ':' + pad(mod(m) % 60)
const rTo = (v, s) => Math.round(v / s) * s
// whole grams either side of a g/kg bound, safe from float noise (70 × 2.2 = 154.00000000000003)
const gUp = v => Math.ceil(v - 1e-6)
const gDown = v => Math.floor(v + 1e-6)
const fin = v => typeof v === 'number' && Number.isFinite(v)
const n3 = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
const at12 = t => clock(t, 0).txt
const DN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const clone = v => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)))
const labelOf = (list, id) => (list.find(x => x[0] === id) || [])[1] || String(id)
const same = (a, b) => JSON.stringify(a === undefined ? null : a) === JSON.stringify(b === undefined ? null : b)
const DAY_KEY = /^\d{4}-\d\d-\d\d$/
const dayOk = k => typeof k === 'string' && DAY_KEY.test(k) && key(fromKey(k)) === k
// hours as text: 6 → "6 hours", 6.5 → "6 h 30"
const hTxt = h => (Number.isInteger(h) ? `${h} hours` : hm(h))

/* ---------- checks ---------- */

const yes = value => ({ok: true, value})
const no = why => ({ok: false, why})
const NOT_NUM = 'That is not a number.'
const NOT_LIST = 'That is not a list.'

// 'H:MM' or 'HH:MM' → 'HH:MM', or '' when it is not a clock time
function asTime(v) {
  if (typeof v !== 'string') return ''
  const m = /^(\d{1,2}):(\d\d)$/.exec(v.trim()), t = m ? pad(+m[1]) + ':' + m[2] : ''
  return isTime(t) ? t : ''
}
// the definition's own need, recomputed from the person and the planned training (stored numbers are not trusted)
function needOf(plan, p) {
  const t = obj(obj(plan).train)
  return energy(p, {days: Array.isArray(t.days) && t.days.length ? t.days.length : undefined, steps: fin(t.steps) ? t.steps : undefined})
}
const clashWhy = c => (c === 'bed' ? 'That ends within 2 hours of bed, or during sleep.' : 'That falls inside your work hours on a work day.')
function idCheck(list, what) {
  return v => (typeof v === 'string' && list().includes(v) ? yes(v) : no(`Not a known ${what}.`))
}
// free text that will be shown: a string, cleaned, inside its length, no markup
function text(v, max, {empty = false} = {}) {
  if (typeof v !== 'string') return no('That is not text.')
  const t = cleanText(v, max + 1)
  if (/[<>]/.test(t)) return no('Plain text only.')
  if (t.length > max) return no(`Too long: ${max} characters at most.`)
  if (!t && !empty) return no('Empty.')
  return yes(t)
}
function lines(v) {
  if (!Array.isArray(v)) return no(NOT_LIST)
  if (v.length > PB.text.lines) return no(`Too many lines: ${PB.text.lines} at most.`)
  const out = []
  for (const r of v) {
    if (!r || typeof r !== 'object') return no('Each line needs its text.')
    const t = text(r.t, PB.text.line)
    if (!t.ok) return t
    const m = r.m === undefined ? 'none' : r.m
    if (!CMKEYS_().includes(m)) return no('Not a known measure.')
    out.push(r.own ? {t: t.value, m, own: 1} : {t: t.value, m})
  }
  return yes(out)
}
function layoutList(list, reg) {
  return v => {
    if (!Array.isArray(v)) return no(NOT_LIST)
    if (v.some(id => typeof id !== 'string' || !Object.hasOwn(reg(), id))) return no('Not a known card or page.')
    return yes(normLayout({[list]: v})[list])
  }
}
// What train.avoid may hold, as program.js buildProgram() reads it: a lift slot (every lift of that
// movement), an accessory key (that accessory), or a curated exercise id (skipped for the next in its list).
function avoidKinds() {
  const ex = new Set()
  for (const g of Object.values(GROUPS).concat(Object.values(ISOLATION))) {
    for (const list of Object.values(obj(g.ex))) for (const x of Array.isArray(list) ? list : []) if (x && typeof x.id === 'string') ex.add(x.id)
  }
  return {slots: SLOTS.map(s => s[0]), acc: Object.keys(ISOLATION).concat('core'), ex}
}
const avoidName = id => (SLOTS.some(s => s[0] === id) ? labelOf(SLOTS, id) : id === 'core' ? 'Core' : Object.hasOwn(ISOLATION, id) ? ISOLATION[id].t : plainName(id) || String(id))
const regs = () => [TODAY_MODULES, SYSTEM_MODULES, SYSTEM_PAGES]
const regOf = id => regs().find(r => Object.hasOwn(r, id))
const names = (v, reg) => (Array.isArray(v) ? v.map(id => (reg(id) || {})[id]?.t || id).join(', ') : '')
const fmtLines = v => (Array.isArray(v) && v.length ? v.map(r => r.t).join(' · ') : 'None')

function kcalCheck(value, plan, p) {
  if (!fin(value)) return no(NOT_NUM)
  const v = rTo(value, PB.kcalStep), en = needOf(plan, p), need = en.need, floor = kcalFloor(p, en), kg = p.body.kg, f = obj(plan.food)
  const block = noDeficit(p)
  if (block && v < rTo(need, PB.kcalStep)) {
    return no(block === 'minor'
      ? 'No deficit is planned under 18. A doctor is the right person to ask about losing weight.'
      : 'Weight is already low for height, so no deficit is planned. It is worth seeing a doctor first.')
  }
  if (v < floor) return no(`Under the floor of ${n3(floor)} kcal: the plan never goes below resting need.`)
  if (v < need * (1 - PB.maxDeficitPct / 100)) return no(`More than ${PB.maxDeficitPct}% under your estimated need of ${n3(need)} kcal.`)
  if ((need - v) * 7 / PB.kcalPerKg > kg * PB.maxLossPctWeek / 100 + 1e-9) return no(`That would mean losing more than about ${PB.maxLossPctWeek}% of body weight a week.`)
  if (v > need * (1 + PB.maxSurplusPct / 100)) return no(`More than ${PB.maxSurplusPct}% over your estimated need of ${n3(need)} kcal.`)
  if (fin(f.protein) && fin(f.fat) && 4 * f.protein + 9 * f.fat > v) return no('Protein and fat alone come to more than that.')
  return yes(v)
}
function sleepCheck(side) {
  return (value, plan, p) => {
    const t = asTime(value)
    if (!t) return no('That is not a clock time.')
    const s = Object.assign({}, obj(plan.sleep), {[side]: t})
    if (!isTime(s.wake) || !isTime(s.bed)) return no('The plan has no sleep times to check against.')
    const h = mod(toMin(s.wake) - toMin(s.bed)) / 60
    if (h < PB.sleep.lo) return no(`That leaves under ${PB.sleep.lo} hours in bed.`)
    if (h > PB.sleep.hi) return no(`That is over ${PB.sleep.hi} hours in bed.`)
    const trade = obj(plan.sleep).trade
    if (trade && fin(trade.hours) && h <= trade.hours) return no(`A sleep trade is running at ${hTxt(trade.hours)}. End it before shortening the night.`)
    const tr = obj(plan.train)
    if (isTime(tr.at) && fin(tr.minutes) && trainClash(tr.at, tr.minutes, [], s, p) === 'bed') return no('Training would then end within 2 hours of bed. Move training first.')
    return yes(t)
  }
}
// a change to the training time, length or days against the rest of the plan
function trainFit(plan, p, patch) {
  const t = Object.assign({}, obj(plan.train), patch), s = obj(plan.sleep)
  if (!isTime(t.at) || !fin(t.minutes) || !Array.isArray(t.days) || !isTime(s.wake) || !isTime(s.bed)) return ''
  return trainClash(t.at, t.minutes, t.days, s, p)
}
function blockCheck(v, b) {
  if (!v || typeof v !== 'object') return no('A block needs a time and a length.')
  const t = asTime(v.at)
  if (!t) return no('That is not a clock time.')
  if (!fin(v.minutes)) return no(NOT_NUM)
  const m = rTo(v.minutes, b.step)
  if (m < b.lo || m > b.hi) return no(`Between ${b.lo} and ${b.hi} minutes.`)
  return yes({at: t, minutes: m})
}

// the floor in force for a definition: its policy, inside the hard bounds
const floorOf = config => normPolicy(obj(config).policy).sleepFloor
// the hours a definition normally plans in bed
function normalHours(config) {
  const s = obj(obj(config).sleep)
  return isTime(s.wake) && isTime(s.bed) ? mod(toMin(s.wake) - toMin(s.bed)) / 60 : fin(s.hours) ? s.hours : null
}
// sleep.trade: sleep planned down for a while, to buy time for a named play (high-performer.md section 5)
function tradeCheck(value, config, p) {
  if (value === null) return yes(null)
  if (!isObj(value)) return no('A trade is the hours, an end date and what the time is for; or none.')
  if (p.body.age != null && p.body.age < PB.minAgeDeficit) return no('No sleep trades under 18. Sleep comes first while you are still growing.')
  if (!fin(value.hours)) return no(NOT_NUM)
  const h = rTo(value.hours, POL.trade.step), normal = normalHours(config), floor = floorOf(config)
  if (normal == null) return no('The plan has no sleep times to check against.')
  if (h < floor.week) return no(`Under the floor of ${hTxt(floor.week)} a night. The engine does not plan below it.`)
  if (h >= normal) return no(`A trade plans less than your usual ${hTxt(normal)}. This does not.`)
  if (!dayOk(value.until)) return no('A trade needs the date it ends, as YYYY-MM-DD.')
  const today = key(new Date())
  if (value.until < today) return no('That end date has passed.')
  if (value.until > key(addDays(fromKey(today), POL.trade.maxDays))) return no(`A trade runs ${POL.trade.maxDays} days at most. Review it then, and renew it if it held up.`)
  const play = text(value.play, POL.trade.play)
  if (!play.ok) return no('Say what the bought time is for.')
  const why = text(value.why === undefined ? '' : value.why, POL.trade.why, {empty: true})
  if (!why.ok) return why
  return yes({hours: h, until: value.until, play: play.value, why: why.value})
}
function intCheck(b, unit) {
  return value => {
    if (!fin(value)) return no(NOT_NUM)
    const v = Math.round(value)
    return v < b.lo || v > b.hi ? no(`Between ${b.lo} and ${b.hi}${unit ? ' ' + unit : ''}.`) : yes(v)
  }
}
function floorCheck(value, config) {
  if (!isObj(value)) return no('The floor is two numbers: hours a night averaged over a week, and on any single night.')
  if (!fin(value.week) || !fin(value.night)) return no(NOT_NUM)
  const F = POL.sleepFloor, week = rTo(value.week, F.step), night = rTo(value.night, F.step)
  if (week < F.week.hard) return no(`The weekly floor cannot go under ${F.week.hard} hours a night. That limit is fixed.`)
  if (week > F.week.hi) return no(`${F.week.hi} hours at most: above that it is a sleep target, not a floor.`)
  if (night < F.night.hard) return no(`No single night is planned under ${F.night.hard} hours. That limit is fixed.`)
  if (night > week) return no('The single-night floor cannot be above the weekly one.')
  const trade = obj(obj(config).sleep).trade
  if (trade && fin(trade.hours) && trade.hours < week) return no(`A sleep trade is running at ${hTxt(trade.hours)}. End it before raising the floor.`)
  return yes({week, night})
}
// train.program: null (built from the choices), or a whole program the person brought in
function programCheck(value) {
  if (value === null) return yes(null)
  if (!isObj(value)) return no('A program is its sessions and their order, or none.')
  if (JSON.stringify(value).length > ENGINE_BOUNDS.value) return no('That program is too large.')
  const p = normProgram(value)
  return p ? yes(p) : no('That program has no session that can be used.')
}
// areas.<id>.on
function onCheck(id) {
  return (value, config) => {
    if (typeof value !== 'boolean') return no('On or off.')
    const a = area(id)
    if (a && a.core && !value) {
      const on = (Array.isArray(obj(config.identity).areas) ? config.identity.areas : []).filter(x => x !== id)
      if (!on.length) return no('At least one area stays on.')
    }
    return yes(value)
  }
}

const P = (label, group, hint, fmt, check, options) => {
  const safe = (value, config, person) => {
    try {
      const r = check(clone(value), obj(config), normProfile(person))
      return r && r.ok ? {ok: true, value: r.value} : {ok: false, why: (r && r.why) || 'Not allowed.'}
    } catch {
      return {ok: false, why: 'That value cannot be read.'}
    }
  }
  const show = v => { try { return String(fmt(v)) } catch { return '' } }
  return options ? {label, group, hint, fmt: show, check: safe, options} : {label, group, hint, fmt: show, check: safe}
}
const opts = list => () => list().map(([id, t]) => ({id, t}))

/** Every value a change may set: path → {label, group, hint, fmt(value) → text,
    check(value, config, person) → {ok: true, value} | {ok: false, why}, options?() → [{id, t}]}.
    check never throws, never mutates, and returns the value normalised (rounded, sorted, trimmed);
    anything outside its bounds, of the wrong type, or that would break a guardrail for this
    person is refused with a reason. A change-set's ops are checked in order against a working
    copy of the definition: see checkChanges(). Areas add `areas.<id>.<key>` entries (registerPaths). */
export const PATHS = {
  'food.kcal': P('Calories', 'food', 'kcal a day, to the nearest 10; from the floor (resting need, or 1,500 men / 1,200 women) to 15% over need; at most 25% under need and 1% of body weight a week; no deficit under 18 or under BMI 18.5',
    v => `${n3(v)} kcal`, kcalCheck),
  'food.protein': P('Protein', 'food', 'g a day; 1.2 to 2.2 g per kg of body weight; must fit inside the calories with fat',
    v => `${v} g`, (value, plan, p) => {
      if (!fin(value)) return no(NOT_NUM)
      const v = Math.round(value), kg = p.body.kg, lo = gDown(kg * PB.protein.lo), hi = gUp(kg * PB.protein.hi), f = obj(plan.food)
      if (v < lo || v > hi) return no(`Between ${lo} and ${hi} g for your weight (${PB.protein.lo} to ${PB.protein.hi} g per kg).`)
      if (fin(f.kcal) && fin(f.fat) && 4 * v + 9 * f.fat > f.kcal) return no('That does not fit inside your calories.')
      return yes(v)
    }),
  'food.fat': P('Fat', 'food', 'g a day; at least 0.6 g per kg; at most 1.5 g per kg or 35% of calories; must fit inside the calories with protein',
    v => `${v} g`, (value, plan, p) => {
      if (!fin(value)) return no(NOT_NUM)
      const v = Math.round(value), kg = p.body.kg, f = obj(plan.food), lo = gUp(kg * PB.fat.lo)
      const hi = Math.max(gDown(kg * PB.fat.hi), fin(f.kcal) ? gDown(f.kcal * PB.fat.maxShare / 9) : 0)
      if (v < lo || v > hi) return no(`Between ${lo} and ${hi} g for your weight and calories.`)
      if (fin(f.kcal) && fin(f.protein) && 4 * f.protein + 9 * v > f.kcal) return no('That does not fit inside your calories.')
      return yes(v)
    }),
  'food.water': P('Water', 'food', 'glasses of 250 ml on a rest day; 6 to 14',
    v => `${v} glasses`, value => {
      if (!fin(value)) return no(NOT_NUM)
      const v = Math.round(value)
      return v < PB.water.lo || v > PB.water.hi ? no(`Between ${PB.water.lo} and ${PB.water.hi} glasses.`) : yes(v)
    }),
  'food.meals': P('Meals a day', 'food', '2 to 5',
    v => `${v} meals`, value => {
      if (!fin(value)) return no(NOT_NUM)
      const v = Math.round(value)
      return v < PB.meals.lo || v > PB.meals.hi ? no(`Between ${PB.meals.lo} and ${PB.meals.hi} meals.`) : yes(v)
    }),

  'sleep.wake': P('Wake', 'sleep', 'HH:MM; 6 to 10 hours after bed', at12, sleepCheck('wake')),
  'sleep.bed': P('Bed', 'sleep', 'HH:MM; 6 to 10 hours before wake; training must still end 2 hours before it', at12, sleepCheck('bed')),
  'sleep.trade': P('Sleep trade', 'sleep', 'null, or {hours: planned sleep while it runs, at or above the weekly floor and under the usual hours; until: YYYY-MM-DD, 28 days ahead at most; play: what the bought time is for; why}; none under 18',
    v => (v ? `${hTxt(v.hours)} a night until ${v.until}, for ${v.play}` : 'None'), tradeCheck),

  'train.split': P('Split', 'train', 'full2 | full3 | ul4 | ulf5 | ppl6; must cover the training days (change the split before adding a day)',
    v => (SPLITS[v] || {}).t || String(v), (value, plan) => {
      if (typeof value !== 'string' || !Object.hasOwn(SPLITS, value)) return no('Not a known split.')
      const n = Array.isArray(obj(plan.train).days) ? plan.train.days.length : 0
      return n > SPLITS[value].days ? no(`${SPLITS[value].t} covers ${SPLITS[value].days} days and the plan has ${n}. Change the days first.`) : yes(value)
    }, () => Object.entries(SPLITS).map(([id, s]) => ({id, t: s.t}))),
  'train.days': P('Training days', 'train', 'days of the week, 0 = Sunday; 2 to 6 of them; no more than the split covers',
    v => (Array.isArray(v) ? v.map(d => DN[d]).join(', ') : ''), (value, plan, p) => {
      if (!Array.isArray(value)) return no(NOT_LIST)
      if (value.some(d => !Number.isInteger(d) || d < 0 || d > 6)) return no('Days are numbered 0 (Sunday) to 6.')
      const v = [...new Set(value)].sort((a, b) => a - b), split = SPLITS[obj(plan.train).split]
      if (v.length < PB.trainDays.lo || v.length > PB.trainDays.hi) return no(`Between ${PB.trainDays.lo} and ${PB.trainDays.hi} training days.`)
      if (split && v.length > split.days) return no(`${split.t} covers ${split.days} days. Change the split first.`)
      const c = trainFit(plan, p, {days: v})
      return c ? no(clashWhy(c)) : yes(v)
    }),
  'train.at': P('Training time', 'train', 'HH:MM; not inside fixed or shift work hours on a work day; must end 2 hours before bed',
    at12, (value, plan, p) => {
      const t = asTime(value)
      if (!t) return no('That is not a clock time.')
      const c = trainFit(plan, p, {at: t})
      return c ? no(clashWhy(c)) : yes(t)
    }),
  'train.minutes': P('Session length', 'train', 'minutes, to the nearest 5; 30 to 120; must still end 2 hours before bed',
    v => `${v} min`, (value, plan, p) => {
      if (!fin(value)) return no(NOT_NUM)
      const v = rTo(value, PB.minutes.step)
      if (v < PB.minutes.lo || v > PB.minutes.hi) return no(`Between ${PB.minutes.lo} and ${PB.minutes.hi} minutes.`)
      const c = trainFit(plan, p, {minutes: v})
      return c ? no(clashWhy(c)) : yes(v)
    }),
  'train.goal': P('Training goal', 'train', 'muscle | strength | lean | fitness | mobility', v => labelOf(GOALS, v), idCheck(() => GOALS.map(x => x[0]), 'goal'), opts(() => GOALS)),
  'train.equip': P('Equipment', 'train', 'gym | dumbbells | home', v => labelOf(EQUIPS, v), idCheck(() => EQUIPS.map(x => x[0]), 'equipment choice'), opts(() => EQUIPS)),
  'train.level': P('Experience', 'train', 'new | regular', v => labelOf(LEVELS, v), idCheck(() => LEVELS.map(x => x[0]), 'level'), opts(() => LEVELS)),
  'train.steps': P('Steps', 'train', 'steps a day, to the nearest 500; 4,000 to 15,000',
    v => `${n3(v)} steps`, value => {
      if (!fin(value)) return no(NOT_NUM)
      const v = rTo(value, PB.steps.step)
      return v < PB.steps.lo || v > PB.steps.hi ? no(`Between ${n3(PB.steps.lo)} and ${n3(PB.steps.hi)} steps.`) : yes(v)
    }),
  'train.cardio': P('Cardio', 'train', 'null, or {perWeek 1 to 5, minutes 10 to 60, kind steady | interval}',
    v => (v ? `${v.perWeek} × ${v.minutes} min ${v.kind === 'interval' ? 'intervals' : 'steady'}` : 'None'), value => {
      if (value === null) return yes(null)
      if (!value || typeof value !== 'object' || Array.isArray(value)) return no('Cardio is sessions a week, minutes and a kind, or none.')
      if (!fin(value.perWeek) || !fin(value.minutes)) return no(NOT_NUM)
      const n = Math.round(value.perWeek), m = rTo(value.minutes, PB.cardio.minutes.step), C = PB.cardio
      if (n === 0) return yes(null)
      if (n < C.perWeek.lo || n > C.perWeek.hi) return no(`Between ${C.perWeek.lo} and ${C.perWeek.hi} sessions a week.`)
      if (m < C.minutes.lo || m > C.minutes.hi) return no(`Between ${C.minutes.lo} and ${C.minutes.hi} minutes.`)
      if (!CARDIO_KINDS.some(k => k.id === value.kind)) return no('Not a known kind of cardio.')
      return yes({perWeek: n, minutes: m, kind: value.kind})
    }),
  'train.avoid': P('Movements left out', 'train', 'up to 20 of: a movement (squat | hinge | push | pull | press), an accessory (quads, hams, calves, …, core), or the library id of a curated exercise',
    v => (Array.isArray(v) && v.length ? v.map(avoidName).join(', ') : 'None'), value => {
      if (!Array.isArray(value)) return no(NOT_LIST)
      const K = avoidKinds(), kind = id => (K.slots.includes(id) ? 0 : K.acc.includes(id) ? 1 : K.ex.has(id) ? 2 : -1)
      if (value.some(id => typeof id !== 'string' || kind(id) < 0)) return no('Not a known movement or exercise.')
      const v = [...new Set(value)]
      if (v.length > PB.avoidMax) return no(`${PB.avoidMax} at most.`)
      // movements first, in slot order; then accessories; then single exercises, as given
      return yes(K.slots.filter(id => v.includes(id)).concat(K.acc.filter(id => v.includes(id)), v.filter(id => kind(id) === 2)))
    }, () => SLOTS.map(([id, t]) => ({id, t})).concat(Object.keys(ISOLATION).map(id => ({id, t: ISOLATION[id].t})), {id: 'core', t: 'Core'})),
  'train.program': P('Program', 'train', 'null (built from the split, goal, equipment, level and session length), or a whole program {v: 1, split, name, sessions, order}',
    v => (v ? String(v.name || 'Your program') : 'Built from your choices'), programCheck),

  'day.focus': P('Focus blocks', 'day', 'up to 2 blocks of {at HH:MM, minutes 25 to 120}; inside the waking day; not overlapping',
    v => (Array.isArray(v) && v.length ? v.map(b => `${at12(b.at)} (${b.minutes} min)`).join(', ') : 'None'), (value, plan) => {
      if (!Array.isArray(value)) return no(NOT_LIST)
      if (value.length > PB.focus.max) return no(`${PB.focus.max} blocks at most.`)
      const s = obj(plan.sleep), g = isTime(s.wake) && isTime(s.bed) ? geo(s) : null, out = []
      for (const b of value) {
        const r = blockCheck(b, PB.focus)
        if (!r.ok) return r
        if (g && g.rel(toMin(r.value.at)) + r.value.minutes > g.awake) return no('That block runs into your sleep.')
        out.push(r.value)
      }
      const rel = b => (g ? g.rel(toMin(b.at)) : toMin(b.at))
      out.sort((a, b) => rel(a) - rel(b))
      if (out.length === 2 && rel(out[0]) + out[0].minutes > rel(out[1])) return no('The two blocks overlap.')
      return yes(out)
    }),
  'day.read': P('Reading', 'day', 'null, or {at HH:MM, minutes 5 to 120}; ends before the phone goes down, 30 minutes before bed',
    v => (v ? `${at12(v.at)}, ${v.minutes} min` : 'None'), (value, plan) => {
      if (value === null) return yes(null)
      const r = blockCheck(value, PB.read)
      if (!r.ok) return r
      const s = obj(plan.sleep)
      if (isTime(s.wake) && isTime(s.bed)) {
        const g = geo(s)
        if (g.rel(toMin(r.value.at)) + r.value.minutes > g.awake - PB.sleep.phone) return no('Reading ends before the phone goes down, 30 minutes before bed.')
      }
      return r
    }),

  'identity.who': P('Who you are becoming', 'identity', 'plain text, up to 160 characters', v => String(v || ''), v => text(v, PB.text.who, {empty: true})),
  'identity.rules': P('Rules', 'identity', 'up to 12 lines of {t: text up to 120 characters, m: a measure id or "none"}', fmtLines, lines,
    () => CMKEYS_().map(id => ({id, t: id}))),
  'identity.wont': P('Won’ts', 'identity', 'up to 12 lines of {t: text up to 120 characters, m: a measure id or "none"}', fmtLines, lines,
    () => CMKEYS_().map(id => ({id, t: id}))),
  'identity.areas': P('Areas to work on', 'identity', '1 to 8 of sleep | train | fuel | focus | mood | people | limits | looks',
    v => (Array.isArray(v) ? v.map(id => (AREA[id] || {}).t || id).join(', ') : ''), value => {
      if (!Array.isArray(value)) return no(NOT_LIST)
      if (value.some(id => typeof id !== 'string' || !AREA_IDS.includes(id))) return no('Not a known area.')
      const v = [...new Set(value)]
      return v.length ? yes(v) : no('At least one area.')
    }, () => AREA_IDS.map(id => ({id, t: (AREA[id] || {}).t || id}))),
  'identity.season': P('Season', 'identity', '{name: up to 40 characters, prio: up to 3 lines of up to 60 characters}',
    v => (v ? [v.name].concat((v.prio || []).filter(Boolean)).join(' · ') : ''), value => {
      if (!value || typeof value !== 'object' || Array.isArray(value)) return no('A season is a name and three priorities.')
      const name = text(value.name, PB.text.seasonName)
      if (!name.ok) return name
      if (!Array.isArray(value.prio) || value.prio.length > 3) return no('Three priorities at most.')
      const prio = []
      for (const x of value.prio) {
        const t = text(x, PB.text.prio, {empty: true})
        if (!t.ok) return t
        prio.push(t.value)
      }
      while (prio.length < 3) prio.push('')
      return yes({name: name.value, prio})
    }),

  'layout.today': P('Today’s cards', 'layout', 'the Today card ids in order; "timeline" stays first', v => names(v, () => TODAY_MODULES), layoutList('today', () => TODAY_MODULES)),
  'layout.system': P('System sections', 'layout', 'the System section ids in order; "score" stays first', v => names(v, () => SYSTEM_MODULES), layoutList('system', () => SYSTEM_MODULES)),
  'layout.nav': P('System pages', 'layout', 'the System page ids in order; "overview" stays first', v => names(v, () => SYSTEM_PAGES), layoutList('nav', () => SYSTEM_PAGES)),
  'layout.hidden': P('Hidden cards and pages', 'layout', 'ids of cards, sections or pages to hide; locked ones cannot be hidden',
    v => (Array.isArray(v) && v.length ? names(v, regOf) : 'None'), value => {
      if (!Array.isArray(value)) return no(NOT_LIST)
      if (value.some(id => typeof id !== 'string' || !regOf(id))) return no('Not a known card or page.')
      const locked = value.find(id => regOf(id)[id].locked)
      if (locked) return no(`${regOf(locked)[locked].t} is always shown.`)
      return yes([...new Set(value)])
    }),

  'policy.deloadPct': P('Deload size', 'policy', '% taken off a lift after a stall or two sessions under its rep range; 5 to 20',
    v => `${v}%`, intCheck(POL.deloadPct, '%')),
  'policy.stallSessions': P('Sessions before a deload', 'policy', 'sessions at the same weight with no rep gained that count as a stall; 2 to 5',
    v => `${v} sessions`, intCheck(POL.stallSessions, 'sessions')),
  'policy.adherence': P('Follow-through assumed', 'policy', 'the share of planned steps a simulation assumes get done, until your own logs say otherwise; 0.5 to 1, to the nearest 0.05',
    v => `${Math.round(v * 100)}%`, value => {
      if (!fin(value)) return no(NOT_NUM)
      const A = POL.adherence, v = Math.round(rTo(value, A.step) * 100) / 100
      return v < A.lo || v > A.hi ? no(`Between ${A.lo} and ${A.hi}.`) : yes(v)
    }),
  'policy.newPerWeek': P('New habits a week', 'policy', 'how many new habits may start in one week; 1 to 5',
    v => `${v} a week`, intCheck(POL.newPerWeek, 'a week')),
  'policy.sleepFloor': P('Sleep floor', 'policy', '{week: hours a night averaged over a week, 5 to 8; night: hours on any single night, 4 up to the weekly figure}; no trade is planned below it',
    v => (v ? `${hTxt(v.week)} a night on average, ${hTxt(v.night)} on any one night` : ''), floorCheck),
}
// the older name; the same object
export const PLAN_PATHS = PATHS

/* ---------- the planner's own forms ---------- */

const todayKey = () => key(new Date())
const daysOn = n => key(addDays(fromKey(todayKey()), n))
// the trade form's bounds: from the floor up to a quarter hour under the usual night
const tradeLo = config => floorOf(config).week
const tradeHi = config => { const h = normalHours(config); return h == null ? PB.sleep.hi : Math.max(tradeLo(config), Math.floor((h - POL.trade.step) / POL.trade.step) * POL.trade.step) }
// a reading block that ends as the phone goes down: 20 minutes before the last half hour
function readDef(config) {
  const s = obj(obj(config).sleep)
  return {at: isTime(s.bed) ? hhmm(toMin(s.bed) - PB.sleep.phone - 20) : '21:30', minutes: 20}
}

/** The forms of the planner's values that hold objects (see the Form shape in areas/base.js).
    Each mirrors its check above: the same fields and bounds. */
export const FORMS = {
  'sleep.trade': {
    kind: 'record', propose: true, empty: null, add: 'Trade sleep for a deadline', none: 'End the trade',
    noneNote: 'Ending it puts your nights back to their usual length from tonight. It is recorded as your change.',
    note: 'Filed as a proposal. On the Mentor page you see what it is expected to cost and what would end it early, and nothing changes until you start it there.',
    fields: [
      {id: 'hours', t: 'Sleep a night while it runs', kind: 'number', unit: 'hours', step: POL.trade.step, min: tradeLo, max: tradeHi, required: true,
        def: config => Math.max(tradeLo(config), Math.min(tradeHi(config), (normalHours(config) || 8) - 1)),
        hint: config => `From the floor of ${hTxt(tradeLo(config))} up to ${hTxt(tradeHi(config))}, to the nearest quarter hour.`},
      {id: 'until', t: 'Until', kind: 'date', min: () => todayKey(), max: () => daysOn(POL.trade.maxDays), def: () => daysOn(14), required: true,
        hint: `${POL.trade.maxDays} days at most. Renewing it is a new proposal.`},
      {id: 'play', t: 'What the hours are for', kind: 'text', maxLen: POL.trade.play, required: true, hint: 'One named thing: a deadline, an exam, a launch.'},
      {id: 'why', t: 'Why now', kind: 'long', maxLen: POL.trade.why},
    ],
    proposal: v => ({title: `Sleep trade: ${hTxt(v.hours)} a night until ${v.until}`, why: [`For ${v.play}.`, v.why].filter(Boolean).join(' ')}),
  },
  'train.cardio': {
    kind: 'record', empty: null, none: 'No cardio',
    fields: [
      {id: 'perWeek', t: 'Sessions a week', kind: 'number', min: PB.cardio.perWeek.lo, max: PB.cardio.perWeek.hi, step: 1, def: 2, required: true},
      {id: 'minutes', t: 'Minutes a session', kind: 'number', unit: 'min', min: PB.cardio.minutes.lo, max: PB.cardio.minutes.hi, step: PB.cardio.minutes.step, def: 30, required: true},
      {id: 'kind', t: 'Kind', kind: 'choice', options: () => CARDIO_KINDS.map(k => ({id: k.id, t: k.id === 'interval' ? 'Intervals' : 'Steady'})), def: 'steady', required: true},
    ],
  },
  'day.focus': {
    kind: 'records', max: PB.focus.max, empty: [], add: 'Add a focus block', item: 'Focus block',
    fields: [
      {id: 'at', t: 'Starts at', kind: 'time', def: '09:00', required: true, hint: 'Inside your waking day; two blocks do not overlap.'},
      {id: 'minutes', t: 'Minutes', kind: 'number', unit: 'min', min: PB.focus.lo, max: PB.focus.hi, step: PB.focus.step, def: 90, required: true},
    ],
  },
  'day.read': {
    kind: 'record', empty: null, none: 'No reading block',
    def: readDef,
    fields: [
      {id: 'at', t: 'Starts at', kind: 'time', required: true, hint: 'It ends before the phone goes down, 30 minutes before bed.'},
      {id: 'minutes', t: 'Minutes', kind: 'number', unit: 'min', min: PB.read.lo, max: PB.read.hi, step: PB.read.step, def: 20, required: true},
    ],
  },
}
for (const [path, form] of Object.entries(FORMS)) PATHS[path].form = cleanForm(form)

/* ---------- areas in the schema ---------- */

const AREA_KEY = /^[a-z][A-Za-z0-9]{0,23}$/

/** Add an area's own changeable values to the schema. paths = {[key]: {label, hint, fmt, check,
    options?, why?, form?}}; each is registered as `areas.<areaId>.<key>` in the group 'areas', and its check
    gets the same wrapping as every other (a copy of the value, never throws). 'on' is the engine's
    own key and cannot be registered. Registering a key again replaces it.
    → the full paths registered. Area modules normally do not call this: listing the values in the
    area's `paths` (areas/base.js) is enough. */
export function registerPaths(areaId, paths) {
  const a = area(areaId), out = []
  if (!a) return out
  for (const [k, d] of Object.entries(obj(paths))) {
    if (!AREA_KEY.test(k) || k === 'on' || !d || typeof d.check !== 'function') continue
    const path = `areas.${a.id}.${k}`
    PATHS[path] = Object.assign(
      P(String(d.label || k), 'areas', String(d.hint || ''), typeof d.fmt === 'function' ? d.fmt : v => (v == null ? '' : String(v)), d.check, typeof d.options === 'function' ? d.options : undefined),
      {area: a.id},
      // the reason a new definition gives for this value: the area's own sentence or (value, person) → sentence
      typeof d.why === 'string' || typeof d.why === 'function' ? {why: d.why} : null,
      cleanForm(d.form) ? {form: cleanForm(d.form)} : null,
    )
    out.push(path)
  }
  return out
}

// every area can be switched on or off; an area's registered values follow it
for (const a of AREAS) {
  PATHS[`areas.${a.id}.on`] = Object.assign(
    P(a.t, 'areas', 'true | false: whether the engine works on this area. Off, it still takes its time in the week; it is just not coached',
      v => (v ? 'On' : 'Off'), onCheck(a.id)),
    {area: a.id},
  )
}
onArea(a => { registerPaths(a.id, a.paths) })

/* ---------- reading and writing a definition ---------- */

/** The value at a path ('food.kcal', 'areas.money.on'), or undefined. */
export function getPath(config, path) {
  let v = config
  for (const k of String(path).split('.')) {
    if (!v || typeof v !== 'object' || !Object.hasOwn(v, k)) return undefined
    v = v[k]
  }
  return v
}

// put a value at a path, creating the objects on the way; nothing else moves
function rawSet(config, path, value) {
  const ks = path.split('.')
  let o = config
  for (const k of ks.slice(0, -1)) {
    if (!isObj(o[k])) o[k] = {}
    o = o[k]
  }
  o[ks[ks.length - 1]] = clone(value)
}

/** Recompute what follows from the stored values, in place: food.need (from the training days and
    steps), pct, rate, mode and carbs; sleep.hours and caffeine. Nothing a person set moves. */
export function settle(config) {
  if (!isObj(config)) return config
  const f = config.food, t = config.train, s = config.sleep
  if (isObj(f)) {
    if (fin(f.bmr) && isObj(t) && Array.isArray(t.days) && fin(t.steps)) f.need = Math.round(f.bmr * activityFactor(t.days.length, t.steps))
    if (fin(f.need) && f.need > 0 && fin(f.kcal) && fin(f.protein) && fin(f.fat)) foodDerived(f)
  }
  if (isObj(s) && isTime(s.wake) && isTime(s.bed)) {
    const g = geo(s)
    s.hours = Math.round(mod(g.wake - g.bed) / 60 * 100) / 100
    s.caffeine = hhmm(g.bed - PB.sleep.caffeine)
  }
  return config
}

// the eight core areas are listed twice: identity.areas (the order they are worked on) and
// areas.<id>.on. Whichever was set, the other follows.
function syncAreas(config, path) {
  const idn = isObj(config.identity) ? config.identity : null
  if (path === 'identity.areas') {
    if (!isObj(config.areas)) config.areas = {}
    const on = idn && Array.isArray(idn.areas) ? idn.areas : []
    for (const id of AREA_IDS) config.areas[id] = Object.assign(obj(config.areas[id]), {on: on.includes(id)})
    return
  }
  const m = /^areas\.([a-z]+)\.on$/.exec(path)
  if (!m || !AREA_IDS.includes(m[1]) || !idn) return
  const id = m[1], on = !!getPath(config, path), cur = Array.isArray(idn.areas) ? idn.areas : []
  if (on && !cur.includes(id)) idn.areas = AREA_IDS.filter(x => x === id || cur.includes(x))
  else if (!on && cur.includes(id)) idn.areas = cur.filter(x => x !== id)
}

/** Set one PATHS value on the definition, in place, and return it. Values that follow from it are
    kept in step: everything settle() recomputes; a reading block left inside the last 30 minutes
    before a new bedtime moves to end as the phone goes down; identity.areas and the eight core
    `areas.<id>.on` switches follow each other. Unknown paths are ignored. It does not check the
    value: pass what PATHS[path].check returned. */
export function setPath(config, path, value) {
  if (!config || typeof config !== 'object' || !Object.hasOwn(PATHS, path)) return config
  rawSet(config, path, value)
  settle(config)
  const s = config.sleep, d = config.day
  if (path.startsWith('sleep.') && isObj(s) && isTime(s.wake) && isTime(s.bed)) {
    const g = geo(s), r = d && d.read
    if (r && isTime(r.at) && fin(r.minutes) && g.rel(toMin(r.at)) + r.minutes > g.awake - PB.sleep.phone) {
      r.minutes = Math.min(r.minutes, Math.max(PB.read.lo, g.awake - PB.sleep.phone))
      r.at = hhmm(g.bed - PB.sleep.phone - r.minutes)
    }
  }
  syncAreas(config, path)
  return config
}

/** Put a list of [{path, from}] back exactly: each value is written as it was, nothing is moved
    along with it, and the derived numbers are recomputed once at the end. Used to revert a change
    whose `before` lists every path it touched (diffPaths). Returns the definition. */
export function restorePaths(config, before) {
  for (const b of Array.isArray(before) ? before : []) {
    if (b && typeof b.path === 'string' && Object.hasOwn(PATHS, b.path)) rawSet(config, b.path, b.from === undefined ? null : b.from)
  }
  return settle(config)
}

/** Every PATHS value that differs between two definitions: [{path, from, to}] (a missing value reads as null). */
export function diffPaths(a, b) {
  const out = []
  for (const path of Object.keys(PATHS)) {
    const from = getPath(a, path), to = getPath(b, path)
    if (!same(from, to)) out.push({path, from: from === undefined ? null : clone(from), to: to === undefined ? null : clone(to)})
  }
  return out
}

/** Check a change-set's ops against a working copy of the definition, in order, so that each is
    judged with the earlier ones applied (a split and its days, calories and protein). An op that
    fails gets one more try after the others, so the order of a dependent pair does not matter.
    → {ok: every op passed, plan: the copy with the passing ops applied (also as `config`),
       changes: [{path, to}] normalised and in the order they must be applied (also as `ops`),
       dropped: [{path, why}]}. The definition given is not touched. */
export function checkChanges(changes, config, person) {
  const work = clone(config) || {}, out = [], dropped = []
  let todo = []
  for (const c of Array.isArray(changes) ? changes : []) {
    const path = c && typeof c === 'object' ? c.path : undefined
    if (typeof path === 'string' && Object.hasOwn(PATHS, path)) todo.push({path, to: c.to})
    else dropped.push({path: String(path), why: 'Not something a proposal can change.'})
  }
  for (let pass = 0; pass < 2; pass++) {
    const failed = []
    for (const c of todo) {
      const r = PATHS[c.path].check(c.to, work, person)
      if (!r.ok) {
        failed.push(pass ? {path: c.path, why: r.why} : c)
        continue
      }
      setPath(work, c.path, r.value)
      out.push({path: c.path, to: r.value})
    }
    if (pass) dropped.push(...failed)
    todo = failed
  }
  return {ok: !dropped.length && out.length > 0, plan: work, config: work, changes: out, ops: out, dropped}
}

/* ---------- the whole definition ---------- */

function policyWhy(pol, pace) {
  return {
    'policy.deloadPct': `After a stall, or two sessions under the rep range, the weight drops ${pol.deloadPct}% and builds back.`,
    'policy.stallSessions': `${pol.stallSessions} sessions at one weight with no rep gained counts as a stall.`,
    'policy.adherence': `Simulation assumes about ${Math.round(pol.adherence * 100)}% of planned steps get done, until your own logs say otherwise.`,
    'policy.newPerWeek': `${pol.newPerWeek === 1 ? 'One new habit' : pol.newPerWeek + ' new habits'} a week on a ${pace} pace. Starting everything at once rarely holds.`,
    'policy.sleepFloor': `Nothing is planned under ${hTxt(pol.sleepFloor.week)} a night averaged over a week, or ${hTxt(pol.sleepFloor.night)} on any one night.`,
  }
}

/** The complete draft definition for a person: the planner's plan, every area's switch and own
    values, the policy, no sleep trade, the program left to the generator. null while required
    answers are missing. Deterministic: the same person and date give the same definition. */
export function buildConfig(person, {now = new Date()} = {}) {
  const plan = buildPlan(person, {now})
  if (!plan) return null
  const p = normProfile(person), why = plan.why
  const cfg = {v: 1, built: plan.built, food: plan.food, sleep: plan.sleep, train: plan.train, day: plan.day, identity: plan.identity, areas: {}, policy: policyDefaults(p.pace), layout: plan.layout, why}
  cfg.sleep.trade = null
  cfg.train.program = null
  why['sleep.trade'] = 'None running. Sleep is traded for time only as a proposal: what the hours are for, what it is expected to cost, and when it ends.'
  why['train.program'] = 'Built from your split, goal, equipment, level and session length.'
  Object.assign(why, policyWhy(cfg.policy, p.pace))
  for (const a of AREAS) {
    let d = {}
    try { d = obj(a.defaults(p)) } catch { /* a faulty area module: the area starts off, with no values */ }
    const on = a.core ? plan.identity.areas.includes(a.id) : d.on === true
    cfg.areas[a.id] = {on}
    why[`areas.${a.id}.on`] = on
      ? (a.core ? 'One of the areas your ranked objectives start with.' : 'On to start.')
      : 'Off to start. Its time still counts in your week; turn it on when you want the engine to work on it.'
  }
  // an area's own values, each through its registered check; anything unregistered is left out
  for (const a of AREAS) {
    let d = {}
    try { d = obj(a.defaults(p)) } catch { /* as above */ }
    for (const [k, v] of Object.entries(d)) {
      const path = `areas.${a.id}.${k}`
      if (k === 'on' || !Object.hasOwn(PATHS, path)) continue
      const c = PATHS[path].check(v, cfg, p)
      if (c.ok) rawSet(cfg, path, c.value)
    }
  }
  // one plain reason for each of an area's own values: the area's (paths[key].why), else a default
  for (const [path, d] of Object.entries(PATHS)) {
    if (!d.area || typeof why[path] === 'string') continue
    let t = ''
    try { t = cleanText(typeof d.why === 'function' ? d.why(clone(getPath(cfg, path)), p) : d.why, PB.text.why) } catch { /* a faulty area module: the default below */ }
    why[path] = t && !/[<>]/.test(t) ? t : `${d.label}: a starting value. Change it on the area’s page or through the Mentor.`
  }
  return cfg
}

/** A stored definition made safe to use: the draft for this person, with every stored value that
    still passes its check laid over it. Stored values that no longer pass (the person changed, the
    data was edited by hand or came from another device, a sleep trade ran out) fall back to the
    draft's. null while the person is incomplete. */
export function normConfig(raw, person, {now = new Date()} = {}) {
  const draft = buildConfig(person, {now})
  if (!draft) return null
  const r = obj(raw), paths = Object.keys(PATHS)
  // two passes: a value can depend on one that comes later in the list (the days and their split)
  for (let pass = 0; pass < 2; pass++) {
    for (const path of paths) {
      const v = getPath(r, path)
      if (v === undefined) continue
      const c = PATHS[path].check(v, draft, person)
      if (c.ok) setPath(draft, path, c.value)
    }
  }
  if (typeof r.built === 'string' && DAY_KEY.test(r.built)) draft.built = r.built
  const why = obj(r.why)
  for (const path of paths) if (typeof why[path] === 'string' && why[path]) draft.why[path] = cleanText(why[path], PB.text.why)
  return draft
}
// the older name
export const normPlan = normConfig
